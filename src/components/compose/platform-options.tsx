"use client";

import { useTranslations } from "next-intl";
import { Choice, Choices, Dropdown, Field, Switch } from "@/components/form";
import {
  facebookVideoType,
  isYouTubeShort,
  TIKTOK_PRIVACY,
  type MediaInfo,
  type PostingOptions,
  type PostKind,
  type TikTokOptions,
  type YouTubeOptions,
} from "@/platforms";

// What TikTok and YouTube want to know. Nothing is chosen for the creator: TikTok's rules ask for that, and
// "made for children" is a legal statement (Architecture, section 4).

const MUSIC = "https://www.tiktok.com/legal/page/global/music-usage-confirmation/en";
const BRANDED = "https://www.tiktok.com/legal/page/global/bc-policy/en";

const outside = (href: string) =>
  function OutsideLink(text: React.ReactNode) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-4">
        {text}
      </a>
    );
  };

export function TikTokFields({
  kind,
  options,
  allowed,
  onChange,
}: {
  kind: PostKind;
  options: TikTokOptions;
  allowed: NonNullable<PostingOptions["tiktok"]>;
  onChange: (options: TikTokOptions) => void;
}) {
  const t = useTranslations("compose");
  const set = (part: Partial<TikTokOptions>) => onChange({ ...options, ...part });
  const privacy = allowed.privacyOptions.filter((p) => TIKTOK_PRIVACY.includes(p));
  const allow = (
    [
      ["allowComments", "tiktokComment", allowed.commentsOff],
      // A photo post has no Duet or Stitch.
      ...(kind === "video"
        ? ([
            ["allowDuet", "tiktokDuet", allowed.duetOff],
            ["allowStitch", "tiktokStitch", allowed.stitchOff],
          ] as const)
        : []),
    ] as const
  ).map(([key, label, off]) => (
    <Choice
      key={key}
      label={t(label)}
      hint={off ? t("tiktokOff") : undefined}
      disabled={off}
      checked={options[key] && !off}
      onChange={(e) => set({ [key]: e.target.checked })}
    />
  ));

  return (
    <div className="flex flex-col gap-5">
      {allowed.nickname && (
        <p className="text-[15px] break-words">
          {t.rich("tiktokPostingTo", { name: allowed.nickname, b: (text) => <strong>{text}</strong> })}
        </p>
      )}
      {privacy.length ? (
        <Dropdown
          label={t("tiktokPrivacyTitle")}
          empty={t("tiktokChoose")}
          hint={options.paidPromotion ? t("tiktokPaidNotPrivate") : undefined}
          options={privacy.map((p) => ({
            value: p,
            label: t(`tiktokPrivacy.${p}`),
            disabled: p === "SELF_ONLY" && options.paidPromotion,
          }))}
          value={options.privacy}
          onChange={(value) => set({ privacy: value })}
        />
      ) : (
        <p className="text-failed text-sm font-semibold">{t("tiktokNoChoices")}</p>
      )}
      {allowed.onlyPrivate && <p className="text-muted-foreground text-sm leading-relaxed">{t("tiktokOnlyPrivate")}</p>}
      <fieldset className="flex flex-col">
        <legend className="text-sm font-semibold">{t("tiktokAllow")}</legend>
        {allow}
      </fieldset>
      <div className="flex flex-col">
        <Switch
          label={t("tiktokPromo")}
          hint={t("tiktokPromoHint")}
          checked={options.promotes}
          onChange={(e) => set({ promotes: e.target.checked, ownBrand: false, paidPromotion: false })}
        />
        {options.promotes && (
          <fieldset className="flex flex-col">
            <legend className="sr-only">{t("tiktokPromo")}</legend>
            <Choice
              label={t("tiktokOwnBrand")}
              hint={t("tiktokOwnBrandHint")}
              checked={options.ownBrand}
              onChange={(e) => set({ ownBrand: e.target.checked })}
            />
            <Choice
              label={t("tiktokPaid")}
              hint={t(options.privacy === "SELF_ONLY" ? "tiktokPaidNotPrivate" : "tiktokPaidHint")}
              disabled={options.privacy === "SELF_ONLY"}
              checked={options.paidPromotion}
              onChange={(e) => set({ paidPromotion: e.target.checked })}
            />
          </fieldset>
        )}
        {(options.ownBrand || options.paidPromotion) && (
          <p role="status" className="text-sm font-semibold">
            {t(options.paidPromotion ? "tiktokLabelPaid" : "tiktokLabelOwn")}
          </p>
        )}
      </div>
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t.rich(options.paidPromotion ? "tiktokAgreePaid" : "tiktokAgree", {
          music: outside(MUSIC),
          policy: outside(BRANDED),
        })}
      </p>
    </div>
  );
}

const yesNo = (value: boolean | null) => (value === null ? "" : value ? "yes" : "no");

export function YouTubeFields({
  options,
  onChange,
}: {
  options: YouTubeOptions;
  onChange: (options: YouTubeOptions) => void;
}) {
  const t = useTranslations("compose");
  const set = (part: Partial<YouTubeOptions>) => onChange({ ...options, ...part });
  const answers = [
    { value: "yes" as const, label: t("yes") },
    { value: "no" as const, label: t("no") },
  ];
  return (
    <div className="flex flex-col gap-5">
      <Field
        label={t("youtubeTitle")}
        placeholder={t("youtubeTitlePlaceholder")}
        hint={t("youtubeTitleCount", { used: String([...options.title.trim()].length) })}
        value={options.title}
        onChange={(e) => set({ title: e.target.value })}
      />
      <Choices
        title={t("youtubePrivacyTitle")}
        options={(["public", "unlisted", "private"] as const).map((p) => ({
          value: p,
          label: t(`youtubePrivacy.${p}`),
        }))}
        value={options.privacy}
        onChange={(privacy) => set({ privacy })}
      />
      <Choices
        title={t("youtubePaidTitle")}
        options={answers}
        value={yesNo(options.paidPromotion)}
        onChange={(v) => set({ paidPromotion: v === "yes" })}
      />
      <Choices
        title={t("youtubeKidsTitle")}
        hint={t("youtubeKidsHint")}
        options={answers}
        value={yesNo(options.madeForKids)}
        onChange={(v) => set({ madeForKids: v === "yes" })}
      />
    </div>
  );
}

/** Reel or Short: the platform decides, so we only say what will happen. */
export function VideoHint({ platform, video }: { platform: string; video: MediaInfo["video"] }) {
  const t = useTranslations("compose");
  if (!video) return null;
  const key =
    platform === "facebook"
      ? facebookVideoType(video) === "REELS"
        ? "willBeReel"
        : "willBeVideo"
      : platform === "youtube" && isYouTubeShort(video)
        ? "willBeShort"
        : null;
  return key && <p className="text-muted-foreground text-sm">{t(key)}</p>;
}
