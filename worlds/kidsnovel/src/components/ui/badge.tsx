import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
        destructive:
          "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/80",
        outline: "text-foreground",
        // ── KidsNovel tag variants ───────────────────────────────────────
        // One brand colour per semantic tag type so character cards and
        // story-review screens read as a playful tag-cloud instead of a
        // wall of neutral pills. Keep this mapping centralised: every tag
        // Badge in the app uses `variant="tag-<kind>"`, so swapping the
        // palette is a one-line change here.
        //
        // Colour assignments (must stay distinct within any single card):
        //   - style    → lavender  (accent)
        //   - age      → blue      (primary)
        //   - gender   → yellow    (vanilla)
        //   - language → green     (success)
        //   - theme    → orange    (destructive)
        //   - interest → lavender  (reused; never in same block as style)
        "tag-style":
          "border-transparent bg-accent text-accent-foreground hover:bg-accent/80",
        "tag-age":
          "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
        "tag-gender":
          "border-transparent bg-vanilla text-vanilla-foreground hover:bg-vanilla/80",
        "tag-language":
          "border-transparent bg-success text-success-foreground hover:bg-success/80",
        "tag-theme":
          "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/80",
        "tag-interest":
          "border-transparent bg-accent text-accent-foreground hover:bg-accent/80",
        "tag-custom":
          "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
