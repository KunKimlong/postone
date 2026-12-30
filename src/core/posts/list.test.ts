import { beforeEach, describe, expect, it } from "vitest";
import { emptyDatabase, makeCreator } from "@/test/data";
import { makePost } from "@/test/posts";
import { listPosts } from "./list";

beforeEach(emptyDatabase);

describe("search in the posts", () => {
  it("finds words in the text and in the YouTube title, and nothing of another creator", async () => {
    const creator = await makeCreator();
    const find = async (words: string) =>
      (await listPosts(creator.workspace.id, null, words)).posts.map((p) => p.caption).sort();
    await makePost({ creator, caption: "Khmer New Year សួស្តី" });
    await makePost({ creator, caption: "a video", platform: "youtube" }); // its title is "A title"
    await makePost({ caption: "Khmer New Year of somebody else" });
    await makePost({ caption: "their video", platform: "youtube" });

    expect(await find("new year")).toEqual(["Khmer New Year សួស្តី"]);
    expect(await find("សួស្តី")).toEqual(["Khmer New Year សួស្តី"]);
    expect(await find("a TITLE")).toEqual(["a video"]);
    expect(await find("nothing like this")).toEqual([]);
    expect(await find("")).toHaveLength(2);
  });

  it("takes %, _ and \\ as they are written", async () => {
    const creator = await makeCreator();
    await makePost({ creator, caption: "50% off" });
    await makePost({ creator, caption: "back\\slash" });
    const find = async (words: string) =>
      (await listPosts(creator.workspace.id, null, words)).posts.map((p) => p.caption);
    expect(await find("%")).toEqual(["50% off"]);
    expect(await find("\\")).toEqual(["back\\slash"]);
    expect(await find("_")).toEqual([]);
  });
});
