import { Phone, Mail, MessageCircle, Info, Share2, Star, Shield, Bell, FileText } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { Browser } from "@capacitor/browser";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { useNavigate } from "react-router-dom";
import abokiLogo from "@/assets/aboki-logo.jpg";
import { toast } from "@/hooks/use-toast";

interface SidebarDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface MenuItem {
  icon: typeof Phone;
  label: string;
  subtitle?: string;
  action: string;
  href?: string;
}

const menuItems: MenuItem[] = [
  {
    icon: Phone,
    label: "Contact Us",
    subtitle: "+2347064937199",
    action: "contact",
    href: "tel:+2347064937199",
  },
  {
    icon: MessageCircle,
    label: "WhatsApp Support",
    subtitle: "+2347064937199",
    action: "whatsapp",
  },
  {
    icon: Mail,
    label: "Email Us",
    subtitle: "abokibdcs@gmail.com",
    action: "email",
    href: "mailto:abokibdcs@gmail.com?subject=Support%20Request",
  },
  { icon: Bell, label: "Enable Notifications", action: "notifications" },
  { icon: Share2, label: "Share App", action: "share" },
  { icon: Star, label: "Rate Us", action: "rate" },
  { icon: Shield, label: "Privacy Policy", action: "privacy" },
  { icon: FileText, label: "Terms of Service", action: "terms" },
  { icon: Info, label: "About Aboki", action: "about" },
];

export function SidebarDrawer({ open, onOpenChange }: SidebarDrawerProps) {
  const isNative = Capacitor.isNativePlatform();
  const navigate = useNavigate();

  const triggerHaptic = async () => {
    if (isNative) {
      try {
        await Haptics.impact({ style: ImpactStyle.Light });
      } catch {
        // Haptics not available
      }
    }
  };

  const openHttpUrl = async (url: string) => {
    if (isNative) {
      try {
        await Browser.open({ url });
        return;
      } catch {
        // Fallback below if Custom Tabs fails
      }
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleMenuAction = async (action: string) => {
    void triggerHaptic();

    try {
      switch (action) {
        case "whatsapp": {
          const whatsappUrl =
            "https://wa.me/2347064937199?text=Hello%2C%20I%20need%20help%20with%20Aboki%20Bureau%20De%20Change";
          await openHttpUrl(whatsappUrl);
          break;
        }
        case "notifications":
          if (isNative) {
            const { PushNotifications } = await import("@capacitor/push-notifications");
            const result = await PushNotifications.requestPermissions();
            if (result.receive === "granted") {
              await PushNotifications.register();
              toast({
                title: "Notifications Enabled",
                description: "You'll receive rate alerts and news updates",
              });
            } else {
              toast({
                title: "Permission Denied",
                description: "Please enable notifications in your device settings",
                variant: "destructive",
              });
            }
          } else if (typeof window !== "undefined" && "Notification" in window) {
            try {
              const permission = await Notification.requestPermission();
              if (permission === "granted") {
                toast({
                  title: "🔔 Notifications Enabled",
                  description: "You will now receive live rate alerts and Aboki BDC updates!",
                });
                try {
                  new Notification("Aboki Bureau De Change", {
                    body: "Push notifications are now active on your device!",
                    icon: "/favicon.png",
                  });
                } catch {
                  // Ignore if restricted
                }
              } else {
                toast({
                  title: "In-App Alerts Active",
                  description: "You can view all live alerts anytime using the Bell icon in the header.",
                });
              }
            } catch {
              toast({
                title: "In-App Alerts Active",
                description: "Live rate alerts and broadcasts appear in the Bell icon at the top right.",
              });
            }
          } else {
            toast({
              title: "In-App Alerts Active",
              description: "Live rate alerts and broadcasts appear in the Bell icon at the top right.",
            });
          }
          break;
        case "share": {
          const shareData = {
            title: "Aboki Bureau De Change",
            text: "Check out Aboki BDC for live exchange rates across Nigeria!",
            url: "https://abokibdc.com.ng",
          };

          if (isNative) {
            await Share.share({
              title: shareData.title,
              text: shareData.text,
              url: shareData.url,
              dialogTitle: "Share Aboki BDC",
            });
          } else if (navigator.share) {
            await navigator.share(shareData);
          } else {
            await navigator.clipboard.writeText(shareData.url);
            toast({ title: "Link copied to clipboard!" });
          }
          break;
        }
        case "rate": {
          const storeUrl =
            Capacitor.getPlatform() === "ios"
              ? "https://apps.apple.com/app/aboki-bdc/id123456789"
              : "https://play.google.com/store/apps/details?id=com.abokibdc.app";

          if (isNative) {
            await openHttpUrl(storeUrl);
          } else {
            toast({
              title: "Rate Us",
              description: "Download our app to rate us on the app store!",
            });
          }
          break;
        }
        case "privacy":
          if (isNative) {
            await openHttpUrl("https://abokibdc.com.ng/privacy-policy");
          } else {
            navigate("/privacy-policy");
          }
          break;
        case "terms":
          if (isNative) {
            await openHttpUrl("https://abokibdc.com.ng/terms-of-service");
          } else {
            navigate("/terms-of-service");
          }
          break;
        case "about":
          toast({
            title: "About Aboki BDC",
            description:
              "Nigeria's currency exchange & travel platform. Providing real-time BDC rates across Nigeria.",
          });
          break;
      }
    } catch (err) {
      console.error("Sidebar action error:", err);
    } finally {
      onOpenChange(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-[280px] p-0 bg-background flex flex-col">
        <SheetHeader className="bg-primary p-4 text-left shrink-0">
          <div className="flex items-center gap-3">
            <img
              src={abokiLogo}
              alt="Aboki BDC"
              className="w-12 h-12 rounded-full object-cover border-2 border-primary-foreground/30"
            />
            <div>
              <SheetTitle className="text-primary-foreground text-lg">
                Aboki BDC
              </SheetTitle>
              <p className="text-primary-foreground/70 text-xs">
                Bureau De Change & Travels
              </p>
            </div>
          </div>
        </SheetHeader>

        <nav className="p-2 flex-1 overflow-y-auto">
          {menuItems.map((item) => {
            const content = (
              <>
                <item.icon className="w-5 h-5 text-primary shrink-0" />
                <div className="flex flex-col text-left min-w-0">
                  <span className="text-sm font-medium leading-tight">{item.label}</span>
                  {item.subtitle && (
                    <span className="text-[11px] text-muted-foreground truncate mt-0.5">
                      {item.subtitle}
                    </span>
                  )}
                </div>
              </>
            );

            if (item.href) {
              return (
                <a
                  key={item.action}
                  href={item.href}
                  onClick={() => {
                    void triggerHaptic();
                    window.setTimeout(() => onOpenChange(false), 150);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-foreground hover:bg-muted active:bg-muted rounded-lg transition-colors"
                >
                  {content}
                </a>
              );
            }

            return (
              <button
                key={item.action}
                type="button"
                onClick={() => handleMenuAction(item.action)}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-foreground hover:bg-muted active:bg-muted rounded-lg transition-colors"
              >
                {content}
              </button>
            );
          })}
        </nav>

        <div className="py-3 px-4 border-t border-border/50 shrink-0">
          <p className="text-xs text-muted-foreground text-center">
            Version 2.0 • © {new Date().getFullYear()} Aboki BDC
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
