import { KeyRound } from "lucide-react";
import { Card } from "@/components/ui/card";

/** Shown in test mode, where the fake connector is used. */
export function TestModeNotice() {
  return (
    <p className="rounded-xl bg-progress-bg px-4 py-3 text-[15px] font-semibold text-progress">
      Test mode: nothing is really posted. Put #fail in a caption to see a failure, or #maybe for no clear answer.
    </p>
  );
}

/** Shown while the Upload-Post API key is missing. */
export function NoKeyNotice() {
  return (
    <Card className="gap-3 border-0 bg-action-bg px-6 py-5 text-action ring-0">
      <p className="flex items-center gap-2 text-base font-bold">
        <KeyRound className="size-5" aria-hidden="true" />
        Add your Upload-Post API key first
      </p>
      <ol className="list-decimal space-y-1 pl-5 text-[15px]">
        <li>
          Create an account at upload-post.com and make an API key in their dashboard. The free plan has no TikTok.
        </li>
        <li>
          In the <code className="font-semibold">postone</code> folder, copy <code className="font-semibold">.env.example</code> to{" "}
          <code className="font-semibold">.env.local</code> and paste the key after{" "}
          <code className="font-semibold">UPLOAD_POST_API_KEY=</code>.
        </li>
        <li>Restart PostOne. Never put the key in Git or send it in a chat.</li>
      </ol>
    </Card>
  );
}
