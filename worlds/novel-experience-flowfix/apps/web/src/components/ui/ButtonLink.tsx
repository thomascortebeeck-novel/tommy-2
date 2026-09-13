import React from "react";
import { Link, type LinkProps } from "react-router-dom";
import { buttonClasses, type ButtonVariant, type ButtonSize, type ButtonShape } from "./Button";

interface ButtonLinkProps extends LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  shape?: ButtonShape;
}

/**
 * A router {@link Link} that looks like a {@link Button}. Use this anywhere a CTA
 * navigates — never wrap a `<Button>` in a `<Link>`. `<a><button>` nests two
 * interactive controls (axe `nested-interactive`, WCAG 4.1.2): the screen reader
 * announces a button inside a link and the user lands on two tab stops for one
 * action. Rendering a single styled anchor fixes both while keeping the visuals.
 */
export function ButtonLink({
  variant = "primary",
  size = "md",
  shape = "rounded",
  className = "",
  children,
  ...props
}: ButtonLinkProps) {
  return (
    <Link {...props} className={buttonClasses({ variant, size, shape, className })}>
      {children}
    </Link>
  );
}
