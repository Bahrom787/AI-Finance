import {
  Briefcase,
  Car,
  CircleQuestionMark,
  Circle,
  Ellipsis,
  Gamepad2,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  Laptop,
  Percent,
  PiggyBank,
  Plane,
  CirclePlus,
  Repeat,
  Shield,
  Shirt,
  ShoppingCart,
  Target,
  Utensils,
  Wifi,
  Baby,
  Dumbbell,
  PawPrint,
  Fuel,
  BookOpen,
  Disc3,
  Coffee,
  Smartphone,
  type LucideIcon,
} from "lucide-react";

/** Whitelisted icon names that can be stored on categories and goals. */
export const ICONS: Record<string, LucideIcon> = {
  "shopping-cart": ShoppingCart,
  utensils: Utensils,
  coffee: Coffee,
  car: Car,
  fuel: Fuel,
  home: House,
  wifi: Wifi,
  smartphone: Smartphone,
  repeat: Repeat,
  "heart-pulse": HeartPulse,
  dumbbell: Dumbbell,
  shirt: Shirt,
  "gamepad-2": Gamepad2,
  music: Disc3,
  "graduation-cap": GraduationCap,
  "book-open": BookOpen,
  laptop: Laptop,
  gift: Gift,
  baby: Baby,
  "paw-print": PawPrint,
  plane: Plane,
  briefcase: Briefcase,
  percent: Percent,
  "plus-circle": CirclePlus,
  "piggy-bank": PiggyBank,
  shield: Shield,
  target: Target,
  ellipsis: Ellipsis,
  circle: Circle,
  "circle-help": CircleQuestionMark,
};

export const ICON_NAMES = Object.keys(ICONS).filter((n) => n !== "circle-help");

export function DynamicIcon({ name, className, style }: { name: string; className?: string; style?: React.CSSProperties }) {
  const Icon = ICONS[name] ?? Circle;
  return <Icon className={className} style={style} aria-hidden />;
}

/** Rounded tile with a tinted background in the category colour. */
export function IconTile({ name, color, size = "md" }: { name: string; color: string; size?: "sm" | "md" | "lg" }) {
  const box = { sm: "size-7 rounded-lg", md: "size-9 rounded-[10px]", lg: "size-11 rounded-xl" }[size];
  const icon = { sm: "size-3.5", md: "size-4", lg: "size-5" }[size];
  return (
    <span className={`grid shrink-0 place-items-center ${box}`} style={{ background: `${color}1f`, color }}>
      <DynamicIcon name={name} className={icon} />
    </span>
  );
}
