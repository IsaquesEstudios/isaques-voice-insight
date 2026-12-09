import darkLogo from "@/assets/omniasyn-logo-lightmode.png.asset.json";
import lightLogo from "@/assets/omniasyn-logo-light.png.asset.json";
import darkIcon from "@/assets/omniasyn-icone-lightmode.png.asset.json";
import lightIcon from "@/assets/omniasyn-icone-darkmode.png.asset.json";
import { useTheme } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

export function BrandLogo({ className }: { className?: string }) {
  const { theme } = useTheme();
  return (
    <img
      src={theme === "dark" ? lightLogo.url : darkLogo.url}
      alt="Omniasyn"
      className={cn("h-7 w-auto object-contain", className)}
    />
  );
}

export function BrandIcon({ className }: { className?: string }) {
  const { theme } = useTheme();
  return (
    <img
      src={theme === "dark" ? lightIcon.url : darkIcon.url}
      alt="Omniasyn"
      className={cn("size-(--space-6) object-contain", className)}
    />
  );
}
