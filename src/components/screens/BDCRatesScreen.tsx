import { useState, useEffect, forwardRef, useCallback, useMemo } from "react";
import { Bell, Plus, Trash2, UserPlus } from "lucide-react";
import { Branch, CityData, branchesData, getBranchCoordinates } from "@/data/branchesData";
import CityCard from "@/components/rates/CityCard";
import BranchDetailSheet from "@/components/rates/BranchDetailSheet";
import RateAlertModal from "@/components/rates/RateAlertModal";
import SearchFilter from "@/components/rates/SearchFilter";
import { RateCardSkeleton } from "@/components/ui/LoadingSkeleton";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import MemberApplicationForm from "@/components/membership/MemberApplicationForm";
import { useRateAlerts } from "@/hooks/useRateAlerts";
import { supabase, subscribeToLiveCatalog } from "@/integrations/supabase/client";

interface BDCRatesScreenProps {
  onRefresh?: () => Promise<void>;
}

const BDCRatesScreen = forwardRef<HTMLDivElement, BDCRatesScreenProps>(
  ({ onRefresh }, ref) => {
    const [isLoading, setIsLoading] = useState(true);
    const [data, setData] = useState<CityData[]>([]);
    const [selectedBranch, setSelectedBranch] = useState<Branch | null>(null);
    const [showBranchDetail, setShowBranchDetail] = useState(false);
    const [showRateAlert, setShowRateAlert] = useState(false);
    const [showMemberForm, setShowMemberForm] = useState(false);
    const [memberDefaultCity, setMemberDefaultCity] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedCurrencies, setSelectedCurrencies] = useState<string[]>([]);

    const { alerts, removeAlert, refreshAlerts } = useRateAlerts();

    const fetchBranches = useCallback(async () => {
      try {
        const cityPriority: Record<string, number> = {
          ABUJA: 1,
          LAGOS: 2,
          "PORT HARCOURT": 3,
          KANO: 4,
          IBADAN: 5,
        };

        const { data: cities, error: citiesError } = await supabase
          .from("cities")
          .select("id, name")
          .eq("is_active", true);

        if (citiesError) throw citiesError;

        const { data: branches, error: branchesError } = await supabase
          .from("branches")
          .select(`
            id,
            name,
            address,
            city_id,
            whatsapp_number,
            operating_hours,
            rating,
            review_count,
            latitude,
            longitude
          `)
          .eq("is_active", true);

        if (branchesError) throw branchesError;

        const { data: rates, error: ratesError } = await supabase
          .from("branch_rates")
          .select(`
            branch_id,
            currency_id,
            denomination,
            buy_rate,
            sell_rate,
            currencies (code, name, flag_url)
          `);

        if (ratesError) throw ratesError;

        const sortedCities = [...(cities || [])].sort((a, b) => {
          const priorityA = cityPriority[a.name.toUpperCase()] || 999;
          const priorityB = cityPriority[b.name.toUpperCase()] || 999;
          if (priorityA !== priorityB) return priorityA - priorityB;
          return a.name.localeCompare(b.name);
        });

        const cityData: CityData[] = sortedCities
          .map((city) => {
            const cityBranches = (branches || []).filter(
              (b) => b.city_id === city.id
            );

            return {
              city: city.name.toUpperCase(),
              branches: cityBranches.map((branch) => {
                const branchRates = (rates || []).filter(
                  (r) => r.branch_id === branch.id
                );
                const coords = getBranchCoordinates({
                  id: branch.id,
                  city: city.name.toUpperCase(),
                  latitude: (branch as any).latitude,
                  longitude: (branch as any).longitude,
                });

                return {
                  id: branch.id,
                  name: branch.name,
                  address: branch.address,
                  city: city.name.toUpperCase(),
                  whatsappNumber: branch.whatsapp_number || "",
                  operatingHours: branch.operating_hours,
                  rating: branch.rating,
                  reviewCount: branch.review_count,
                  latitude: coords.lat,
                  longitude: coords.lng,
                  currencies: branchRates.map((rate) => ({
                    code: (rate.currencies as any)?.code || "",
                    flag: (rate.currencies as any)?.flag_url || "",
                    buyRate: rate.buy_rate,
                    sellRate: rate.sell_rate,
                    denomination: rate.denomination || undefined,
                  })),
                };
              }),
            };
          });

        const nextData = cityData.length > 0 ? cityData : branchesData;
        setData(nextData);

        // Keep selectedBranch coordinates in sync if sheet is open
        setSelectedBranch((prev) => {
          if (!prev) return null;
          for (const group of nextData) {
            const found = group.branches.find((b) => b.id === prev.id);
            if (found) return found;
          }
          return prev;
        });
      } catch (error) {
        console.error("Error fetching branches:", error);
        setData(branchesData);
      } finally {
        setIsLoading(false);
      }
    }, []);

    useEffect(() => {
      fetchBranches();
      const handleDbUpdate = () => {
        fetchBranches();
        refreshAlerts();
      };
      const unsubscribe = subscribeToLiveCatalog(() => {
        fetchBranches();
        refreshAlerts();
      });
      window.addEventListener("aboki-db-updated", handleDbUpdate);
      return () => {
        unsubscribe();
        window.removeEventListener("aboki-db-updated", handleDbUpdate);
      };
    }, [fetchBranches, refreshAlerts]);

    const handleBranchSelect = (branch: Branch) => {
      setSelectedBranch(branch);
      setShowBranchDetail(true);
    };

    const handleCurrencyToggle = (currency: string) => {
      setSelectedCurrencies((prev) =>
        prev.includes(currency)
          ? prev.filter((c) => c !== currency)
          : [...prev, currency]
      );
    };

    const handleClearFilters = () => {
      setSearchQuery("");
      setSelectedCurrencies([]);
    };

    const filteredData = useMemo(() => {
      return data
        .map((cityGroup) => {
          const cityMatches = cityGroup.city
            .toLowerCase()
            .includes(searchQuery.toLowerCase());

          // When no search/currency filters are active, keep newly added empty cities visible too
          if (!searchQuery && selectedCurrencies.length === 0 && cityGroup.branches.length === 0) {
            return cityGroup;
          }

          const matchingBranches = cityGroup.branches.filter((branch) => {
            const branchMatchesSearch =
              !searchQuery ||
              cityMatches ||
              branch.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
              branch.address.toLowerCase().includes(searchQuery.toLowerCase());

            const branchMatchesCurrency =
              selectedCurrencies.length === 0 ||
              selectedCurrencies.every((curr) =>
                branch.currencies.some((c) => c.code === curr)
              );

            return branchMatchesSearch && branchMatchesCurrency;
          });

          return {
            ...cityGroup,
            branches: matchingBranches,
          };
        })
        .filter((cityGroup) => {
          if (!searchQuery && selectedCurrencies.length === 0) return true;
          if (
            searchQuery &&
            selectedCurrencies.length === 0 &&
            cityGroup.city.toLowerCase().includes(searchQuery.toLowerCase())
          ) {
            return true;
          }
          return cityGroup.branches.length > 0;
        });
    }, [data, searchQuery, selectedCurrencies]);

    if (isLoading) {
      return (
        <div className="flex flex-col gap-4 p-4 pb-8">
          {[1, 2, 3, 4].map((i) => (
            <RateCardSkeleton key={i} />
          ))}
        </div>
      );
    }

    return (
      <>
        <div ref={ref} className="flex flex-col gap-4 p-4 pb-8">
          {/* Search & Currency Filter */}
          <SearchFilter
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedCurrencies={selectedCurrencies}
            onCurrencyToggle={handleCurrencyToggle}
            onClearFilters={handleClearFilters}
          />

          {/* Split Action Row: Half Rate Alerts | Half Become a Member */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              {/* Left Half: Rate Alerts */}
              <button
                type="button"
                onClick={() => setShowRateAlert(true)}
                className="bg-card rounded-xl p-3 border border-border shadow-sm hover:border-primary/40 active:scale-[0.98] transition-all text-left flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4 text-primary" />
                  </div>
                  <span className="inline-flex items-center gap-0.5 px-2 py-1 bg-primary text-primary-foreground rounded-md text-[10px] font-bold">
                    <Plus className="w-3 h-3" />
                    Add
                  </span>
                </div>
                <div>
                  <p className="text-xs font-bold text-card-foreground leading-tight">
                    Rate Alerts ({alerts.length})
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">
                    Notify on target rate
                  </p>
                </div>
              </button>

              {/* Right Half: Become a Member */}
              <button
                type="button"
                onClick={() => {
                  setMemberDefaultCity("");
                  setShowMemberForm(true);
                }}
                className="bg-primary text-primary-foreground rounded-xl p-3 border border-primary shadow-sm hover:bg-primary/90 active:scale-[0.98] transition-all text-left flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                    <UserPlus className="w-4 h-4 text-white" />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wide text-white/90 bg-white/15 px-2 py-1 rounded-md">
                    Join
                  </span>
                </div>
                <div>
                  <p className="text-xs font-bold text-white leading-tight">
                    Become a Member
                  </p>
                  <p className="text-[10px] text-white/80 mt-0.5 leading-snug">
                    List your BDC branch
                  </p>
                </div>
              </button>
            </div>

            {alerts.length > 0 && (
              <div className="bg-card rounded-xl p-2.5 border border-border space-y-1.5">
                {alerts.slice(0, 3).map((alert) => (
                  <div
                    key={alert.id}
                    className="flex items-center justify-between text-xs bg-secondary/10 px-2.5 py-1.5 rounded-lg"
                  >
                    <span className="text-card-foreground font-medium">
                      {alert.currency} {alert.type === "above" ? "≥" : "≤"} ₦
                      {alert.targetRate.toLocaleString()}
                      {alert.branchName ? ` • ${alert.branchName}` : ""}
                    </span>
                    <button
                      onClick={() => removeAlert(alert.id)}
                      className="text-muted-foreground hover:text-destructive p-1"
                      aria-label="Delete alert"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* City Cards */}
          {filteredData.length === 0 ? (
            <div className="bg-card rounded-xl p-8 text-center border border-border">
              <p className="text-sm font-medium text-card-foreground">
                No matching branches found
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Try clearing your search or currency filters
              </p>
            </div>
          ) : (
            filteredData.map((cityData) => (
              <CityCard
                key={cityData.city}
                cityData={cityData}
                onBranchSelect={handleBranchSelect}
                onBecomeMember={(cityName) => {
                  setMemberDefaultCity(cityName);
                  setShowMemberForm(true);
                }}
              />
            ))
          )}
        </div>

        {/* Branch Detail Sheet */}
        <BranchDetailSheet
          branch={selectedBranch}
          open={showBranchDetail}
          onOpenChange={setShowBranchDetail}
        />

        {/* Global Rate Alert Modal */}
        <RateAlertModal
          open={showRateAlert}
          onOpenChange={(open) => {
            setShowRateAlert(open);
            if (!open) refreshAlerts();
          }}
        />

        {/* Become a Member / Submit Branch Drawer */}
        <Drawer open={showMemberForm} onOpenChange={setShowMemberForm}>
          <DrawerContent className="bg-card border-border rounded-t-2xl max-h-[88vh]">
            <div className="p-4 overflow-y-auto">
              <MemberApplicationForm
                source="mobile_app"
                variant="mobile"
                defaultCity={memberDefaultCity}
              />
            </div>
          </DrawerContent>
        </Drawer>
      </>
    );
  }
);

BDCRatesScreen.displayName = "BDCRatesScreen";

export default BDCRatesScreen;
