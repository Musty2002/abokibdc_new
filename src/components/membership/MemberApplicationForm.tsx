import { useState, useEffect } from "react";
import {
  Building2,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Mail,
  MapPin,
  UserPlus,
  Clock,
  Phone,
  Send,
  RotateCcw,
} from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

const SUPPORT_WHATSAPP = "2347064937199";
const SUPPORT_EMAIL = "abokibdcs@gmail.com";

interface MemberApplicationFormProps {
  source: "mobile_app" | "website";
  variant?: "mobile" | "website";
  defaultCity?: string;
  onSuccess?: () => void;
}

interface SubmittedApplication {
  referenceCode: string;
  fullName: string;
  phone: string;
  whatsappNumber: string;
  email: string;
  branchName: string;
  cityName: string;
  address: string;
  operatingHours: string;
  notes: string;
}

export default function MemberApplicationForm({
  source,
  variant = "mobile",
  defaultCity = "",
  onSuccess,
}: MemberApplicationFormProps) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [email, setEmail] = useState("");
  const [branchName, setBranchName] = useState("");
  const [cityName, setCityName] = useState(defaultCity);
  const [address, setAddress] = useState("");
  const [operatingHours, setOperatingHours] = useState("8:00 AM - 6:00 PM");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<SubmittedApplication | null>(null);

  useEffect(() => {
    if (defaultCity) {
      setCityName(defaultCity);
    }
  }, [defaultCity]);

  const isWebsite = variant === "website";

  const buildWhatsAppUrl = (data: SubmittedApplication) => {
    const lines = [
      `Hello Aboki Bureau De Change Admin!`,
      `I just submitted a *Become a Member / Branch Listing* application:`,
      `Reference: *${data.referenceCode}*`,
      `Applicant: ${data.fullName}`,
      `Branch Name: *${data.branchName}*`,
      `City / Town: ${data.cityName}`,
      `Address: ${data.address}`,
      `Phone: ${data.phone}`,
      data.whatsappNumber ? `WhatsApp: ${data.whatsappNumber}` : "",
      data.email ? `Email: ${data.email}` : "",
      data.operatingHours ? `Hours: ${data.operatingHours}` : "",
      data.notes ? `Notes: ${data.notes}` : "",
    ].filter(Boolean);

    return `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(lines.join("\n"))}`;
  };

  const buildMailtoUrl = (data: SubmittedApplication) => {
    const subject = `Member Branch Application (${data.referenceCode}) - ${data.branchName}`;
    const body = [
      `Reference Code: ${data.referenceCode}`,
      `Applicant Full Name: ${data.fullName}`,
      `Phone: ${data.phone}`,
      data.whatsappNumber ? `WhatsApp: ${data.whatsappNumber}` : "",
      data.email ? `Email: ${data.email}` : "",
      `Branch / Business Name: ${data.branchName}`,
      `City / Town: ${data.cityName}`,
      `Branch Address: ${data.address}`,
      data.operatingHours ? `Operating Hours: ${data.operatingHours}` : "",
      data.notes ? `Notes: ${data.notes}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(body)}`;
  };

  const handleOpenExternal = async (url: string) => {
    if (url.startsWith("tel:") || url.startsWith("mailto:")) {
      const link = document.createElement("a");
      link.href = url;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }

    if (Capacitor.isNativePlatform()) {
      try {
        await Browser.open({ url });
        return;
      } catch {
        // Fallback below
      }
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const cleanName = fullName.trim();
    const cleanPhone = phone.trim();
    const cleanBranch = branchName.trim();
    const cleanCity = cityName.trim();
    const cleanAddress = address.trim();

    if (cleanName.length < 2) {
      toast({
        title: "Full Name Required",
        description: "Please enter your full name.",
        variant: "destructive",
      });
      return;
    }

    if (cleanPhone.length < 5) {
      toast({
        title: "Phone Number Required",
        description: "Please enter a valid contact phone number.",
        variant: "destructive",
      });
      return;
    }

    if (cleanBranch.length < 2 || cleanCity.length < 2 || cleanAddress.length < 3) {
      toast({
        title: "Branch Details Incomplete",
        description: "Please provide your branch name, town/city, and full address.",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      const randomDigits = Math.floor(1000 + Math.random() * 9000);
      const referenceCode = `ABM-${randomDigits}`;
      const cleanWa = whatsappNumber.trim() || cleanPhone;

      const { error } = await supabase.from("member_applications").insert({
        reference_code: referenceCode,
        full_name: cleanName.slice(0, 120),
        phone: cleanPhone.slice(0, 40),
        whatsapp_number: cleanWa.slice(0, 40),
        email: email.trim() ? email.trim().slice(0, 160) : null,
        branch_name: cleanBranch.slice(0, 120),
        city_name: cleanCity.slice(0, 80),
        address: cleanAddress.slice(0, 300),
        operating_hours: operatingHours.trim()
          ? operatingHours.trim().slice(0, 120)
          : "8:00 AM - 6:00 PM",
        notes: notes.trim() ? notes.trim().slice(0, 600) : null,
        source,
        status: "pending",
      });

      if (error) throw error;

      setReceipt({
        referenceCode,
        fullName: cleanName,
        phone: cleanPhone,
        whatsappNumber: cleanWa,
        email: email.trim(),
        branchName: cleanBranch,
        cityName: cleanCity,
        address: cleanAddress,
        operatingHours: operatingHours.trim() || "8:00 AM - 6:00 PM",
        notes: notes.trim(),
      });

      toast({
        title: "Application Submitted!",
        description: `Ref ${referenceCode} sent to our admin team for verification and branch listing.`,
      });
      onSuccess?.();
    } catch (err: any) {
      let msg = err?.message || "Could not submit your membership application. Please try again.";
      try {
        const parsed = JSON.parse(msg);
        if (parsed?.error) msg = parsed.error;
      } catch {
        // plain string message
      }
      toast({
        title: "Submission Error",
        description: msg,
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setReceipt(null);
    setFullName("");
    setPhone("");
    setWhatsappNumber("");
    setEmail("");
    setBranchName("");
    setCityName(defaultCity);
    setAddress("");
    setOperatingHours("8:00 AM - 6:00 PM");
    setNotes("");
  };

  if (receipt) {
    const whatsappHref = buildWhatsAppUrl(receipt);
    const mailtoHref = buildMailtoUrl(receipt);

    return (
      <div
        className={
          isWebsite
            ? "rounded-2xl bg-white border-2 border-emerald-500/40 p-6 sm:p-8 text-slate-900 space-y-5 shadow-md"
            : "rounded-xl bg-card border-2 border-emerald-500/40 p-4 space-y-4 shadow-sm"
        }
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-emerald-500/15 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">
              Application Received
            </span>
            <h3
              className={
                isWebsite
                  ? "text-xl font-extrabold text-slate-900 mt-0.5"
                  : "text-base font-bold text-card-foreground mt-0.5"
              }
            >
              Reference: {receipt.referenceCode}
            </h3>
            <p
              className={
                isWebsite
                  ? "text-xs text-slate-600 mt-1"
                  : "text-xs text-muted-foreground mt-1"
              }
            >
              Thank you! Our Admin team has received your branch details. Once approved, your branch will appear live on both the Aboki BDC Mobile App and Website.
            </p>
          </div>
        </div>

        <div
          className={
            isWebsite
              ? "rounded-xl bg-slate-50 border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-700"
              : "rounded-lg bg-muted/50 border border-border p-3 space-y-1.5 text-xs"
          }
        >
          <p>
            <span className="opacity-70">Applicant:</span>{" "}
            <strong className="font-semibold">{receipt.fullName}</strong>
          </p>
          <p>
            <span className="opacity-70">Phone:</span>{" "}
            <strong className="font-semibold">{receipt.phone}</strong>
          </p>
          <p>
            <span className="opacity-70">Branch Name:</span>{" "}
            <strong className="font-semibold">{receipt.branchName}</strong>
          </p>
          <p>
            <span className="opacity-70">Town / City:</span>{" "}
            <strong className="font-semibold">{receipt.cityName}</strong>
          </p>
          <p className={isWebsite ? "sm:col-span-2" : ""}>
            <span className="opacity-70">Address:</span>{" "}
            <strong className="font-semibold">{receipt.address}</strong>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          {Capacitor.isNativePlatform() ? (
            <button
              type="button"
              onClick={() => handleOpenExternal(whatsappHref)}
              className="flex-1 h-10 px-4 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              Follow Up on WhatsApp
            </button>
          ) : (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 h-10 px-4 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              Follow Up on WhatsApp
            </a>
          )}

          <a
            href={mailtoHref}
            className={
              isWebsite
                ? "h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                : "h-10 px-4 rounded-lg bg-secondary hover:bg-secondary/80 text-secondary-foreground text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            }
          >
            <Mail className="w-4 h-4" />
            Email Copy
          </a>

          <button
            type="button"
            onClick={handleReset}
            className={
              isWebsite
                ? "h-10 px-4 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                : "h-10 px-4 rounded-lg border border-border hover:bg-muted text-muted-foreground text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            }
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Application
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={
        isWebsite
          ? "rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 space-y-5 shadow-lg"
          : "space-y-3.5"
      }
    >
      <div>
        <span
          className={
            isWebsite
              ? "inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-red-600"
              : "inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-primary"
          }
        >
          <UserPlus className="w-3.5 h-3.5" />
          Partner & Branch Registration
        </span>
        <h3
          className={
            isWebsite
              ? "text-xl sm:text-2xl font-sans font-bold text-slate-950 mt-1"
              : "text-base font-bold text-card-foreground mt-0.5"
          }
        >
          Become a Member & List Your BDC Branch
        </h3>
        <p
          className={
            isWebsite
              ? "text-xs sm:text-sm text-slate-600 mt-1"
              : "text-[11px] text-muted-foreground mt-0.5"
          }
        >
          Submit your BDC office details below. After admin review and approval, your town and branch rates will appear live on both our mobile app and website.
        </p>
      </div>

      <div className={isWebsite ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" : "space-y-3"}>
        <div>
          <label
            className={
              isWebsite
                ? "block text-xs font-bold text-slate-700 mb-1.5"
                : "block text-[11px] font-semibold text-card-foreground mb-1"
            }
          >
            Your Full Name *
          </label>
          <input
            type="text"
            required
            maxLength={120}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g., Alhaji Musa Ibrahim"
            className={
              isWebsite
                ? "w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600"
                : "w-full h-9 px-3 rounded-lg bg-background border border-input text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            }
          />
        </div>

        <div>
          <label
            className={
              isWebsite
                ? "block text-xs font-bold text-slate-700 mb-1.5"
                : "block text-[11px] font-semibold text-card-foreground mb-1"
            }
          >
            <span className="inline-flex items-center gap-1">
              <Phone className="w-3 h-3 text-red-600" />
              Phone Number *
            </span>
          </label>
          <input
            type="tel"
            required
            maxLength={40}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+234 800 000 0000"
            className={
              isWebsite
                ? "w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600"
                : "w-full h-9 px-3 rounded-lg bg-background border border-input text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            }
          />
        </div>

        <div>
          <label
            className={
              isWebsite
                ? "block text-xs font-bold text-slate-700 mb-1.5"
                : "block text-[11px] font-semibold text-card-foreground mb-1"
            }
          >
            WhatsApp Number (Optional)
          </label>
          <input
            type="tel"
            maxLength={40}
            value={whatsappNumber}
            onChange={(e) => setWhatsappNumber(e.target.value)}
            placeholder="Same as phone if left blank"
            className={
              isWebsite
                ? "w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600"
                : "w-full h-9 px-3 rounded-lg bg-background border border-input text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            }
          />
        </div>

        <div>
          <label
            className={
              isWebsite
                ? "block text-xs font-bold text-slate-700 mb-1.5"
                : "block text-[11px] font-semibold text-card-foreground mb-1"
            }
          >
            Email Address (Optional)
          </label>
          <input
            type="email"
            maxLength={160}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@business.com"
            className={
              isWebsite
                ? "w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600"
                : "w-full h-9 px-3 rounded-lg bg-background border border-input text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            }
          />
        </div>

        <div>
          <label
            className={
              isWebsite
                ? "block text-xs font-bold text-slate-700 mb-1.5"
                : "block text-[11px] font-semibold text-card-foreground mb-1"
            }
          >
            <span className="inline-flex items-center gap-1">
              <Building2 className="w-3 h-3 text-red-600" />
              Business / Branch Name *
            </span>
          </label>
          <input
            type="text"
            required
            maxLength={120}
            value={branchName}
            onChange={(e) => setBranchName(e.target.value)}
            placeholder="e.g., Arewa FX — Sabon Gari"
            className={
              isWebsite
                ? "w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600"
                : "w-full h-9 px-3 rounded-lg bg-background border border-input text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            }
          />
        </div>

        <div>
          <label
            className={
              isWebsite
                ? "block text-xs font-bold text-slate-700 mb-1.5"
                : "block text-[11px] font-semibold text-card-foreground mb-1"
            }
          >
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3 h-3 text-red-600" />
              City / Town *
            </span>
          </label>
          <input
            type="text"
            required
            maxLength={80}
            value={cityName}
            onChange={(e) => setCityName(e.target.value)}
            placeholder="e.g., Kano, Sokoto, Ibadan"
            className={
              isWebsite
                ? "w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600"
                : "w-full h-9 px-3 rounded-lg bg-background border border-input text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            }
          />
        </div>

        <div className={isWebsite ? "md:col-span-2" : ""}>
          <label
            className={
              isWebsite
                ? "block text-xs font-bold text-slate-700 mb-1.5"
                : "block text-[11px] font-semibold text-card-foreground mb-1"
            }
          >
            Full Branch Address *
          </label>
          <input
            type="text"
            required
            maxLength={300}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Street name, landmark, plaza or suite number"
            className={
              isWebsite
                ? "w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600"
                : "w-full h-9 px-3 rounded-lg bg-background border border-input text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            }
          />
        </div>

        <div>
          <label
            className={
              isWebsite
                ? "block text-xs font-bold text-slate-700 mb-1.5"
                : "block text-[11px] font-semibold text-card-foreground mb-1"
            }
          >
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3 text-red-600" />
              Operating Hours
            </span>
          </label>
          <input
            type="text"
            maxLength={120}
            value={operatingHours}
            onChange={(e) => setOperatingHours(e.target.value)}
            placeholder="e.g., 8:00 AM - 6:00 PM"
            className={
              isWebsite
                ? "w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600"
                : "w-full h-9 px-3 rounded-lg bg-background border border-input text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            }
          />
        </div>
      </div>

      <div>
        <label
          className={
            isWebsite
              ? "block text-xs font-bold text-slate-700 mb-1.5"
              : "block text-[11px] font-semibold text-card-foreground mb-1"
          }
        >
          Currencies You Trade / Additional Notes (Optional)
        </label>
        <textarea
          rows={isWebsite ? 3 : 2}
          maxLength={600}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g., USD, GBP, EUR, SAR, AED — or any extra details for admin verification..."
          className={
            isWebsite
              ? "w-full p-3 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-600"
              : "w-full p-2.5 rounded-lg bg-background border border-input text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          }
        />
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className={
          isWebsite
            ? "w-full sm:w-auto px-7 h-11 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors shadow-md"
            : "w-full h-10 rounded-lg bg-primary hover:bg-primary/90 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-xs"
        }
      >
        {isSubmitting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Submitting Application...
          </>
        ) : (
          <>
            <Send className="w-4 h-4" />
            Submit Membership Application
          </>
        )}
      </button>
    </form>
  );
}
