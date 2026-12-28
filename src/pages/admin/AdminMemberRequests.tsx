import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  UserPlus,
  CheckCircle2,
  XCircle,
  Trash2,
  Loader2,
  RefreshCw,
  MapPin,
  Phone,
  MessageCircle,
  Clock,
  Smartphone,
  Globe,
  Building2,
  Search,
  ExternalLink,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { getBranchCoordinates } from '@/data/branchesData';
import { format } from 'date-fns';

interface MemberApplication {
  id: string;
  reference_code: string;
  full_name: string;
  phone: string;
  whatsapp_number: string | null;
  email: string | null;
  branch_name: string;
  city_name: string;
  address: string;
  operating_hours: string | null;
  notes: string | null;
  source: 'mobile_app' | 'website';
  status: 'pending' | 'approved' | 'rejected';
  approved_branch_id: string | null;
  approved_city_id: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

const STATUS_STYLE: Record<MemberApplication['status'], string> = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
};

function getReadableError(error: any, fallback: string) {
  const raw = error?.message || '';
  try {
    const parsed = JSON.parse(raw);
    return parsed?.error || fallback;
  } catch {
    return raw || fallback;
  }
}

export default function AdminMemberRequests() {
  const [applications, setApplications] = useState<MemberApplication[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [appToDelete, setAppToDelete] = useState<MemberApplication | null>(null);
  const { toast } = useToast();
  const { user, role } = useAdminAuth();

  useEffect(() => {
    fetchApplications();
  }, []);

  async function fetchApplications() {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('member_applications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(150);

      if (error) throw error;
      setApplications((data as MemberApplication[]) || []);
    } catch (error: any) {
      toast({
        title: 'Error Loading Applications',
        description: getReadableError(error, 'Could not load member branch applications.'),
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  }

  async function handleApprove(app: MemberApplication) {
    setProcessingId(app.id);
    try {
      const now = new Date().toISOString();
      const targetCityName = app.city_name.trim();

      // 1. Find existing city (case-insensitive) or create a new active city
      const { data: allCities, error: citiesErr } = await supabase
        .from('cities')
        .select('id, name, is_active');
      if (citiesErr) throw citiesErr;

      let cityRecord = (allCities || []).find(
        (c: any) => String(c.name || '').trim().toLowerCase() === targetCityName.toLowerCase()
      );

      let cityId = cityRecord?.id;
      let cityCreated = false;

      if (!cityId) {
        const { data: createdCity, error: createCityErr } = await supabase
          .from('cities')
          .insert({
            name: targetCityName.slice(0, 80),
            is_active: true,
          })
          .select()
          .single();
        if (createCityErr) throw createCityErr;
        cityId = createdCity.id;
        cityCreated = true;
      } else if (cityRecord && !cityRecord.is_active) {
        await supabase.from('cities').update({ is_active: true }).eq('id', cityId);
      }

      // 2. Create the approved active branch live in Firestore
      const coords = getBranchCoordinates({ city: targetCityName });
      const { data: createdBranch, error: branchErr } = await supabase
        .from('branches')
        .insert({
          city_id: cityId,
          name: app.branch_name.trim().slice(0, 120),
          address: app.address.trim().slice(0, 300),
          whatsapp_number: (app.whatsapp_number || app.phone).trim().slice(0, 40),
          operating_hours: (app.operating_hours || '8:00 AM - 6:00 PM').trim().slice(0, 120),
          latitude: coords.lat,
          longitude: coords.lng,
          rating: 5.0,
          review_count: 0,
          is_active: true,
        })
        .select()
        .single();

      if (branchErr) throw branchErr;

      // 3. Mark application approved and link created IDs
      const { error: updateErr } = await supabase
        .from('member_applications')
        .update({
          status: 'approved',
          approved_branch_id: createdBranch.id,
          approved_city_id: cityId,
          reviewed_by: user?.id || null,
          reviewed_at: now,
        })
        .eq('id', app.id);

      if (updateErr) throw updateErr;

      setApplications((prev) =>
        prev.map((item) =>
          item.id === app.id
            ? {
                ...item,
                status: 'approved',
                approved_branch_id: createdBranch.id,
                approved_city_id: cityId,
                reviewed_by: user?.id || null,
                reviewed_at: now,
              }
            : item
        )
      );

      toast({
        title: 'Branch Approved & Published Live!',
        description: `${app.branch_name} is now live in ${targetCityName}${
          cityCreated ? ' (new city created)' : ''
        } on both the mobile app and website.`,
      });
    } catch (error: any) {
      toast({
        title: 'Approval Failed',
        description: getReadableError(error, 'Could not approve and publish this branch.'),
        variant: 'destructive',
      });
    } finally {
      setProcessingId(null);
    }
  }

  async function handleReject(app: MemberApplication) {
    setProcessingId(app.id);
    try {
      const now = new Date().toISOString();
      const { error } = await supabase
        .from('member_applications')
        .update({
          status: 'rejected',
          reviewed_by: user?.id || null,
          reviewed_at: now,
        })
        .eq('id', app.id);

      if (error) throw error;

      setApplications((prev) =>
        prev.map((item) =>
          item.id === app.id
            ? { ...item, status: 'rejected', reviewed_by: user?.id || null, reviewed_at: now }
            : item
        )
      );

      toast({
        title: 'Application Rejected',
        description: `${app.branch_name} application marked as rejected.`,
      });
    } catch (error: any) {
      toast({
        title: 'Action Failed',
        description: getReadableError(error, 'Could not reject application.'),
        variant: 'destructive',
      });
    } finally {
      setProcessingId(null);
    }
  }

  async function confirmDelete() {
    if (!appToDelete) return;
    const target = appToDelete;
    setAppToDelete(null);
    setProcessingId(target.id);
    try {
      const { error } = await supabase
        .from('member_applications')
        .delete()
        .eq('id', target.id);
      if (error) throw error;

      setApplications((prev) => prev.filter((item) => item.id !== target.id));
      toast({
        title: 'Deleted',
        description: 'Application removed from list.',
      });
    } catch (error: any) {
      toast({
        title: 'Delete Failed',
        description: getReadableError(error, 'Could not delete application.'),
        variant: 'destructive',
      });
    } finally {
      setProcessingId(null);
    }
  }

  const counts = {
    total: applications.length,
    pending: applications.filter((a) => a.status === 'pending').length,
    approved: applications.filter((a) => a.status === 'approved').length,
    rejected: applications.filter((a) => a.status === 'rejected').length,
  };

  const filtered = applications.filter((item) => {
    const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      item.branch_name.toLowerCase().includes(q) ||
      item.city_name.toLowerCase().includes(q) ||
      item.full_name.toLowerCase().includes(q) ||
      item.reference_code.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <UserPlus className="h-6 w-6 text-red-600" />
            Member & Branch Applications
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Review and accept user-submitted BDC branches to publish them live on the app & website
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={fetchApplications}>
          <RefreshCw className="h-4 w-4 mr-1.5" />
          Refresh
        </Button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">Total Requests</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{counts.total}</p>
        </div>
        <div className="bg-white rounded-xl border border-amber-200 p-4">
          <p className="text-xs font-medium text-amber-700">Pending Review</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{counts.pending}</p>
        </div>
        <div className="bg-white rounded-xl border border-emerald-200 p-4">
          <p className="text-xs font-medium text-emerald-700">Approved & Live</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{counts.approved}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-500">Rejected</p>
          <p className="text-2xl font-bold text-slate-700 mt-1">{counts.rejected}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Search branch name, town, applicant, or ref..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-white border-slate-300 text-slate-900"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-44 bg-white border-slate-300 text-slate-900">
            <SelectValue placeholder="Filter status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Delete Confirmation Dialog */}
      <Dialog open={Boolean(appToDelete)} onOpenChange={(open) => !open && setAppToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Application</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-600">
            Remove the application for <strong>{appToDelete?.branch_name}</strong>? (If already approved, the live branch itself will stay active.)
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAppToDelete(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete}>
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Applications Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center px-4">
            <Building2 className="h-12 w-12 text-slate-300 mb-3" />
            <h3 className="font-semibold text-slate-900">No member branch applications</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md">
              When users fill the "Become a Member" form on the Mobile App or Website, their branch submissions appear here ready for one-click approval.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50">
                  <TableHead className="text-slate-700">Ref / Applicant</TableHead>
                  <TableHead className="text-slate-700">Proposed Branch & Town</TableHead>
                  <TableHead className="text-slate-700">Status</TableHead>
                  <TableHead className="text-slate-700 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((item) => {
                  const cleanDigits = (item.whatsapp_number || item.phone).replace(/[^0-9]/g, '');
                  const replyText = `Hello ${item.full_name}! Regarding your Aboki BDC branch listing request ${item.reference_code} for ${item.branch_name} (${item.city_name}).`;
                  const isBusy = processingId === item.id;

                  return (
                    <TableRow key={item.id}>
                      <TableCell className="align-top">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded">
                              {item.reference_code}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                              {item.source === 'mobile_app' ? (
                                <>
                                  <Smartphone className="w-2.5 h-2.5" /> App
                                </>
                              ) : (
                                <>
                                  <Globe className="w-2.5 h-2.5" /> Web
                                </>
                              )}
                            </span>
                          </div>
                          <p className="font-semibold text-slate-900 text-sm">{item.full_name}</p>
                          <p className="text-xs text-slate-600">{item.phone}</p>
                          {item.email && <p className="text-xs text-slate-400">{item.email}</p>}
                          <p className="text-[11px] text-slate-400">
                            {item.created_at
                              ? format(new Date(item.created_at), 'MMM d, yyyy HH:mm')
                              : 'Recently'}
                          </p>
                        </div>
                      </TableCell>

                      <TableCell className="align-top">
                        <div className="space-y-1 max-w-sm">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-900 text-sm">
                              {item.branch_name}
                            </span>
                            <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-700">
                              {item.city_name}
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-600 flex items-start gap-1">
                            <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                            <span>{item.address}</span>
                          </p>
                          {item.operating_hours && (
                            <p className="text-xs text-slate-500 flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              {item.operating_hours}
                            </p>
                          )}
                          {item.notes && (
                            <p className="text-xs text-slate-500 bg-slate-50 p-2 rounded border border-slate-100 mt-1">
                              {item.notes}
                            </p>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="align-top">
                        <div className="space-y-2">
                          <Badge className={`border capitalize ${STATUS_STYLE[item.status]}`}>
                            {item.status}
                          </Badge>
                          {item.status === 'approved' && item.approved_branch_id && (
                            <Link
                              to={`/admin/branches/${item.approved_branch_id}/edit`}
                              className="flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline whitespace-nowrap"
                            >
                              Set Pin & Rates
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="align-top text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {item.status === 'pending' && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => handleApprove(item)}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                                )}
                                Accept & Publish
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => handleReject(item)}
                                className="text-red-600 border-red-200 hover:bg-red-50 text-xs h-8"
                              >
                                <XCircle className="h-3.5 w-3.5 mr-1" />
                                Reject
                              </Button>
                            </>
                          )}
                          <a
                            href={`https://wa.me/${cleanDigits}?text=${encodeURIComponent(replyText)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center h-8 px-2.5 rounded-md bg-green-600 hover:bg-green-700 text-white text-xs font-semibold"
                            title="Message on WhatsApp"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                          <a
                            href={`tel:${item.phone}`}
                            className="inline-flex items-center justify-center h-8 px-2.5 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700"
                            title="Call Applicant"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                          {role === 'super_admin' && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => setAppToDelete(item)}
                              className="text-slate-400 hover:text-red-600 h-8 px-2"
                              title="Delete application"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
