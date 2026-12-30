import Link from "next/link";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button";

// Buttons and links that are easy to tap (at least 44px), and where a long Khmer label can use two lines.

const big = "h-auto min-h-11 gap-2 px-4 py-2 text-[15px] leading-snug font-bold whitespace-normal [&_svg]:size-[18px]";

export const textLink =
  "inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground";

export function BigButton({ className, type = "button", ...props }: React.ComponentProps<typeof Button>) {
  return <Button type={type} className={cn(big, className)} {...props} />;
}

export function BigLink({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<typeof Link> & { variant?: "default" | "outline" | "secondary" }) {
  return <Link className={cn(buttonVariants({ variant }), big, className)} {...props} />;
}
