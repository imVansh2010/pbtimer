import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";

type Variant = "primary" | "default" | "ghost" | "danger" | "outline";
type Size = "sm" | "md" | "icon" | "icon-xs";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  children?: ReactNode;
}

const base =
  "relative inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium select-none " +
  "cursor-pointer transition-colors duration-150 disabled:pointer-events-none disabled:opacity-40";

const variants: Record<Variant, string> = {
  primary:
    "bg-[color-mix(in_oklab,var(--color-accent)_55%,black)] text-white hover:brightness-115 active:brightness-95",
  default: "bg-white/[0.09] text-chalk hover:bg-white/[0.14]",
  outline: "border border-white/[0.12] text-chalk-dim hover:bg-white/[0.05] hover:text-chalk",
  ghost: "text-muted hover:bg-white/[0.06] hover:text-chalk",
  danger: "text-bad hover:bg-bad/10",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-[13.5px] pointer-coarse:h-10",
  md: "h-10 px-4 text-[14px] pointer-coarse:h-11",
  icon: "size-9 pointer-coarse:size-11",
  "icon-xs": "size-7 rounded-md pointer-coarse:size-10",
};

export function Button({
  variant = "default",
  size = "md",
  className,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button type={type} className={cn(base, variants[variant], sizes[size], className)} {...rest}>
      {children}
    </button>
  );
}

export function IconButton({
  label,
  variant = "ghost",
  size = "icon",
  className,
  children,
  ...rest
}: Omit<ButtonProps, "children" | "aria-label"> & {
  label: string;
  children: ReactNode;
}) {
  return (
    <Button
      aria-label={label}
      title={label}
      variant={variant}
      size={size}
      className={className}
      {...rest}
    >
      {children}
    </Button>
  );
}
