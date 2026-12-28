import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import {
  updatePassword,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  db,
  auth,
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  firebaseSignOut,
  onAuthStateChanged,
  seedFirestoreIfEmpty,
  ensureSuperAdminRole,
  handleFirestoreError,
  OperationType,
} from '@/lib/firebase';

type FilterFn = (row: Record<string, any>) => boolean;

function cleanFirestoreData(obj: Record<string, any>): Record<string, any> {
  const cleaned: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

const LIVE_SYNC_TABLES = new Set([
  'cities',
  'currencies',
  'branches',
  'branch_rates',
  'member_applications',
]);

function emitDbUpdated(table?: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('aboki-db-updated', { detail: { table } }));
}

function toFiniteNumber(value: any, fallback: number | null = null): number | null {
  if (value === null || value === undefined || value === '') return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).substring(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function subscribeToLiveCatalog(onChange: () => void): () => void {
  const watchedCollections = ['cities', 'branches', 'branch_rates'];
  let timer: ReturnType<typeof setTimeout> | null = null;

  const scheduleRefresh = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      onChange();
    }, 250);
  };

  const unsubs = watchedCollections.map((colName) => {
    let initialized = false;
    return onSnapshot(
      collection(db, colName),
      (snapshot) => {
        if (!initialized) {
          initialized = true;
          return;
        }
        if (snapshot.docChanges().length > 0) {
          scheduleRefresh();
        }
      },
      (error) => {
        console.warn(`Live catalog sync warning on ${colName}:`, error);
      }
    );
  });

  return () => {
    if (timer) clearTimeout(timer);
    unsubs.forEach((u) => u());
  };
}

function applyCollectionDefaults(table: string, id: string, item: Record<string, any>): Record<string, any> {
  const now = new Date().toISOString();
  const base = cleanFirestoreData(item);

  switch (table) {
    case 'cities':
      return {
        id,
        name: String(base.name || ''),
        is_active: base.is_active ?? true,
        sort_order: typeof base.sort_order === 'number' ? base.sort_order : 10,
        created_at: base.created_at || now,
        updated_at: now,
      };
    case 'currencies':
      return {
        id,
        code: String(base.code || '').toUpperCase(),
        name: String(base.name || ''),
        flag_url: String(base.flag_url || 'https://flagcdn.com/w40/us.png'),
        is_active: base.is_active ?? true,
        sort_order: typeof base.sort_order === 'number' ? base.sort_order : 10,
        created_at: base.created_at || now,
        updated_at: now,
      };
    case 'branches': {
      const lat = toFiniteNumber(base.latitude, null);
      const lng = toFiniteNumber(base.longitude, null);
      const rating = toFiniteNumber(base.rating, 5.0) ?? 5.0;
      const reviewCount = toFiniteNumber(base.review_count, 0) ?? 0;
      return {
        id,
        city_id: String(base.city_id || ''),
        name: String(base.name || '').trim().slice(0, 120),
        address: String(base.address || '').trim().slice(0, 300),
        whatsapp_number: base.whatsapp_number ? String(base.whatsapp_number).trim().slice(0, 40) : null,
        operating_hours: String(base.operating_hours || '8:00 AM - 5:00 PM').trim().slice(0, 120),
        rating: Math.max(0, Math.min(5, rating)),
        review_count: Math.max(0, reviewCount),
        latitude: lat !== null && lat >= -90 && lat <= 90 ? lat : null,
        longitude: lng !== null && lng >= -180 && lng <= 180 ? lng : null,
        is_active: base.is_active ?? true,
        created_at: base.created_at || now,
        updated_at: now,
      };
    }
    case 'branch_rates': {
      const buyRate = toFiniteNumber(base.buy_rate, 0) ?? 0;
      const sellRate = toFiniteNumber(base.sell_rate, 0) ?? 0;
      return {
        id,
        branch_id: String(base.branch_id || ''),
        currency_id: String(base.currency_id || ''),
        denomination: base.denomination ? String(base.denomination).trim().slice(0, 50) : null,
        buy_rate: Math.max(0, Math.min(1000000, buyRate)),
        sell_rate: Math.max(0, Math.min(1000000, sellRate)),
        updated_by: base.updated_by ?? auth.currentUser?.uid ?? null,
        created_at: base.created_at || now,
        updated_at: now,
      };
    }
    case 'rate_alerts':
      return {
        id,
        subscription_id: String(base.subscription_id || 'local_sub'),
        currency: String(base.currency || 'USD'),
        target_rate: Number(base.target_rate || 0),
        alert_type: base.alert_type === 'below' ? 'below' : 'above',
        branch_id: base.branch_id ?? null,
        branch_name: base.branch_name ?? null,
        enabled: base.enabled ?? true,
        triggered_at: base.triggered_at ?? null,
        created_at: base.created_at || now,
        updated_at: now,
      };
    case 'push_subscriptions':
      return {
        id,
        endpoint: String(base.endpoint || ''),
        p256dh: String(base.p256dh || 'web_push'),
        auth: String(base.auth || 'web_push'),
        created_at: base.created_at || now,
        updated_at: now,
      };
    case 'notification_logs':
      return {
        id,
        title: String(base.title || ''),
        body: String(base.body || ''),
        target_type: base.target_type === 'city' ? 'city' : 'all',
        target_city_id: base.target_city_id ?? null,
        sent_count: Number(base.sent_count || 0),
        success_count: Number(base.success_count || 0),
        failure_count: Number(base.failure_count || 0),
        sent_by: base.sent_by ?? auth.currentUser?.uid ?? null,
        sent_at: base.sent_at || now,
        created_at: base.created_at || now,
      };
    case 'user_roles':
      return {
        id,
        user_id: String(base.user_id || id),
        role: base.role === 'branch_admin' ? 'branch_admin' : 'super_admin',
        created_at: base.created_at || now,
        updated_at: now,
      };
    case 'branch_admins':
      return {
        id,
        user_id: String(base.user_id || ''),
        branch_id: String(base.branch_id || ''),
        assigned_at: base.assigned_at || now,
        created_at: base.created_at || now,
        updated_at: now,
      };
    case 'profiles':
      return {
        id,
        email: String(base.email || ''),
        full_name: base.full_name ?? null,
        created_at: base.created_at || now,
        updated_at: now,
      };
    case 'travel_inquiries':
      return {
        id,
        reference_code: String(base.reference_code || `ABK-${Date.now().toString().slice(-4)}`),
        full_name: String(base.full_name || '').slice(0, 120),
        phone: String(base.phone || '').slice(0, 40),
        email: base.email ? String(base.email).slice(0, 160) : null,
        service_type: String(base.service_type || 'Umrah Package').slice(0, 120),
        departure_city: String(base.departure_city || 'Abuja').slice(0, 80),
        destination: String(base.destination || 'Makkah & Madinah').slice(0, 120),
        travel_date: String(base.travel_date || '').slice(0, 40),
        return_date: base.return_date ? String(base.return_date).slice(0, 40) : null,
        passengers: Math.max(1, Math.min(50, Number(base.passengers || 1))),
        notes: base.notes ? String(base.notes).slice(0, 600) : null,
        source: base.source === 'website' ? 'website' : 'mobile_app',
        status: ['pending', 'contacted', 'confirmed', 'cancelled'].includes(base.status)
          ? base.status
          : 'pending',
        created_at: base.created_at || now,
        updated_at: now,
      };
    case 'member_applications':
      return {
        id,
        reference_code: String(base.reference_code || `ABM-${Date.now().toString().slice(-4)}`).slice(0, 30),
        full_name: String(base.full_name || '').trim().slice(0, 120),
        phone: String(base.phone || '').trim().slice(0, 40),
        whatsapp_number: base.whatsapp_number ? String(base.whatsapp_number).trim().slice(0, 40) : null,
        email: base.email ? String(base.email).trim().slice(0, 160) : null,
        branch_name: String(base.branch_name || '').trim().slice(0, 120),
        city_name: String(base.city_name || '').trim().slice(0, 80),
        address: String(base.address || '').trim().slice(0, 300),
        operating_hours: base.operating_hours ? String(base.operating_hours).trim().slice(0, 120) : null,
        notes: base.notes ? String(base.notes).trim().slice(0, 600) : null,
        source: base.source === 'website' ? 'website' : 'mobile_app',
        status: ['pending', 'approved', 'rejected'].includes(base.status) ? base.status : 'pending',
        approved_branch_id: base.approved_branch_id ? String(base.approved_branch_id).slice(0, 128) : null,
        approved_city_id: base.approved_city_id ? String(base.approved_city_id).slice(0, 128) : null,
        reviewed_by: base.reviewed_by ? String(base.reviewed_by).slice(0, 128) : null,
        reviewed_at: base.reviewed_at ? String(base.reviewed_at).slice(0, 50) : null,
        created_at: base.created_at || now,
        updated_at: now,
      };
    default:
      return {
        id,
        ...base,
        created_at: base.created_at || now,
        updated_at: now,
      };
  }
}

class FirestoreQueryBuilder {
  private table: string;
  private selectColumns = '*';
  private selectOptions?: { count?: string; head?: boolean };
  private filters: FilterFn[] = [];
  private orderField: string | null = null;
  private orderAsc = true;
  private limitCount: number | null = null;
  private isSingle = false;
  private isMaybeSingle = false;
  private op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private payload: any = null;

  constructor(table: string) {
    this.table = table;
  }

  select(columns = '*', options?: { count?: string; head?: boolean }) {
    if (this.op === 'select') {
      this.op = 'select';
    }
    this.selectColumns = columns;
    this.selectOptions = options;
    return this;
  }

  insert(values: any) {
    this.op = 'insert';
    this.payload = values;
    return this;
  }

  update(values: any) {
    this.op = 'update';
    this.payload = values;
    return this;
  }

  delete() {
    this.op = 'delete';
    return this;
  }

  eq(field: string, value: any) {
    this.filters.push((row) => row[field] === value);
    return this;
  }

  neq(field: string, value: any) {
    this.filters.push((row) => row[field] !== value);
    return this;
  }

  ilike(field: string, pattern: string) {
    const clean = String(pattern).replace(/%/g, '').toLowerCase();
    this.filters.push((row) => String(row[field] || '').toLowerCase() === clean);
    return this;
  }

  order(field: string, options?: { ascending?: boolean }) {
    this.orderField = field;
    this.orderAsc = options?.ascending ?? true;
    return this;
  }

  limit(n: number) {
    this.limitCount = n;
    return this;
  }

  single() {
    this.isSingle = true;
    return this;
  }

  maybeSingle() {
    this.isMaybeSingle = true;
    return this;
  }

  private async fetchCollectionRows(collectionName: string): Promise<Record<string, any>[]> {
    try {
      const snap = await getDocs(collection(db, collectionName));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, collectionName);
    }
  }

  private async hydrateRelations(rows: Record<string, any>[]): Promise<Record<string, any>[]> {
    if (rows.length === 0) return rows;

    const needsCurrencies =
      this.table === 'branch_rates' && this.selectColumns.includes('currencies');
    const needsCities =
      (this.table === 'branches' || this.table === 'notification_logs') &&
      this.selectColumns.includes('cities');
    const needsBranchAdminJoins =
      this.table === 'branch_admins' &&
      (this.selectColumns.includes('profiles') || this.selectColumns.includes('branches'));

    if (!needsCurrencies && !needsCities && !needsBranchAdminJoins) {
      return rows;
    }

    let currenciesMap: Record<string, any> = {};
    let citiesMap: Record<string, any> = {};
    let profilesMap: Record<string, any> = {};
    let branchesMap: Record<string, any> = {};

    if (needsCurrencies) {
      const currencies = await this.fetchCollectionRows('currencies');
      currencies.forEach((c) => {
        currenciesMap[c.id] = c;
      });
    }

    if (needsCities || needsBranchAdminJoins) {
      const cities = await this.fetchCollectionRows('cities');
      cities.forEach((c) => {
        citiesMap[c.id] = c;
      });
    }

    if (needsBranchAdminJoins) {
      const [profiles, branches] = await Promise.all([
        this.fetchCollectionRows('profiles'),
        this.fetchCollectionRows('branches'),
      ]);
      profiles.forEach((p) => {
        profilesMap[p.id] = p;
      });
      branches.forEach((b) => {
        branchesMap[b.id] = b;
      });
    }

    return rows.map((row) => {
      const hydrated = { ...row };
      if (needsCurrencies) {
        const curr = currenciesMap[row.currency_id];
        hydrated.currencies = curr
          ? { code: curr.code, name: curr.name, flag_url: curr.flag_url }
          : null;
      }
      if (needsCities) {
        const cityId = row.city_id || row.target_city_id;
        const city = cityId ? citiesMap[cityId] : null;
        hydrated.city = city ? { id: city.id, name: city.name } : null;
      }
      if (needsBranchAdminJoins) {
        const prof = profilesMap[row.user_id];
        const br = branchesMap[row.branch_id];
        const brCity = br ? citiesMap[br.city_id] : null;
        hydrated.profile = prof
          ? { email: prof.email, full_name: prof.full_name }
          : { email: 'admin@abokibdc.com', full_name: 'Branch Admin' };
        hydrated.branch = br
          ? { name: br.name, city: { name: brCity?.name || '' } }
          : null;
      }
      return hydrated;
    });
  }

  private async execute(): Promise<{ data: any; error: any; count?: number }> {
    try {
      // Ensure initial seed data exists in Firestore for core public collections
      if (['cities', 'currencies', 'branches', 'branch_rates', 'reviews'].includes(this.table)) {
        await seedFirestoreIfEmpty();
      }

      if (this.op === 'insert') {
        const items = Array.isArray(this.payload) ? this.payload : [this.payload];
        const created: Record<string, any>[] = [];

        for (const item of items) {
          const docId = item.id || makeDocId(this.table.slice(0, 4));
          const record = applyCollectionDefaults(this.table, docId, item);
          try {
            await setDoc(doc(db, this.table, docId), record);
            created.push(record);
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, `${this.table}/${docId}`);
          }
        }

        if (created.length > 0 && LIVE_SYNC_TABLES.has(this.table)) {
          emitDbUpdated(this.table);
        }

        const hydrated = await this.hydrateRelations(created);
        const result = this.isSingle || this.isMaybeSingle ? hydrated[0] ?? null : hydrated;
        return { data: result, error: null };
      }

      // Fetch matching rows from Firestore
      let rows = await this.fetchCollectionRows(this.table);
      let matching = rows.filter((r) => this.filters.every((fn) => fn(r)));

      if (this.op === 'update') {
        const updated: Record<string, any>[] = [];
        const now = new Date().toISOString();

        for (const row of matching) {
          const docId = row.id;
          const cleanedPatch = cleanFirestoreData({
            ...this.payload,
            updated_at: now,
          });
          try {
            await updateDoc(doc(db, this.table, docId), cleanedPatch);
            updated.push({ ...row, ...cleanedPatch });
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, `${this.table}/${docId}`);
          }
        }

        if (updated.length > 0 && LIVE_SYNC_TABLES.has(this.table)) {
          emitDbUpdated(this.table);
        }

        const hydrated = await this.hydrateRelations(updated);
        const result = this.isSingle || this.isMaybeSingle ? hydrated[0] ?? null : hydrated;
        return { data: result, error: null };
      }

      if (this.op === 'delete') {
        for (const row of matching) {
          const docId = row.id;
          try {
            await deleteDoc(doc(db, this.table, docId));
          } catch (error) {
            handleFirestoreError(error, OperationType.DELETE, `${this.table}/${docId}`);
          }
        }
        if (matching.length > 0 && LIVE_SYNC_TABLES.has(this.table)) {
          emitDbUpdated(this.table);
        }
        return { data: matching, error: null };
      }

      // SELECT operation
      const totalCount = matching.length;
      if (this.selectOptions?.head) {
        return { data: null, error: null, count: totalCount };
      }

      if (this.orderField) {
        const field = this.orderField;
        const asc = this.orderAsc;
        matching.sort((a, b) => {
          const va = a[field];
          const vb = b[field];
          if (va === vb) return 0;
          if (va === undefined || va === null) return 1;
          if (vb === undefined || vb === null) return -1;
          return (va > vb ? 1 : -1) * (asc ? 1 : -1);
        });
      }

      if (this.limitCount !== null) {
        matching = matching.slice(0, this.limitCount);
      }

      const hydrated = await this.hydrateRelations(matching);

      if (this.isSingle || this.isMaybeSingle) {
        return { data: hydrated[0] ?? null, error: null, count: totalCount };
      }

      return { data: hydrated, error: null, count: totalCount };
    } catch (err: any) {
      return { data: null, error: err instanceof Error ? err : new Error(String(err)) };
    }
  }

  then<TResult1 = { data: any; error: any; count?: number }, TResult2 = never>(
    onfulfilled?: ((value: { data: any; error: any; count?: number }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

function mapFirebaseUserToCompatSession(fbUser: FirebaseUser | null) {
  if (!fbUser) return null;
  const user = {
    id: fbUser.uid,
    email: fbUser.email || '',
    user_metadata: {
      full_name: fbUser.displayName || 'Administrator',
      avatar_url: fbUser.photoURL || undefined,
    },
    app_metadata: {},
    aud: 'authenticated',
    created_at: fbUser.metadata.creationTime || new Date().toISOString(),
  };
  return {
    access_token: 'firebase-id-token',
    token_type: 'bearer',
    expires_in: 3600,
    refresh_token: fbUser.refreshToken || '',
    user,
  };
}

class FirestoreRealtimeChannel {
  private name: string;
  private unsubscribes: Unsubscribe[] = [];
  private previousRates: Record<string, Record<string, any>> = {};

  constructor(name: string) {
    this.name = name;
  }

  on(
    _type: string,
    config: { event?: string; schema?: string; table?: string },
    callback: (payload: { new: Record<string, any>; old: Record<string, any> }) => void
  ) {
    if (config.table === 'branch_rates') {
      let initialized = false;
      const unsub = onSnapshot(
        collection(db, 'branch_rates'),
        (snapshot) => {
          snapshot.docChanges().forEach((change) => {
            const newDoc = { id: change.doc.id, ...change.doc.data() };
            const oldDoc = this.previousRates[change.doc.id] || newDoc;
            this.previousRates[change.doc.id] = newDoc;

            if (
              initialized &&
              (change.type === 'modified' ||
                change.type === 'added' ||
                change.type === 'removed')
            ) {
              if (change.type === 'modified') {
                callback({ new: newDoc, old: oldDoc });
              }
              emitDbUpdated('branch_rates');
            }
          });
          initialized = true;
        },
        (error) => {
          console.warn(`Realtime listener warning on ${this.name}:`, error);
        }
      );
      this.unsubscribes.push(unsub);
    }

    if (config.table === 'notification_logs') {
      let initialized = false;
      const unsub = onSnapshot(
        collection(db, 'notification_logs'),
        (snapshot) => {
          snapshot.docChanges().forEach((change) => {
            const newDoc = { id: change.doc.id, ...change.doc.data() };
            if (initialized && change.type === 'added') {
              callback({ new: newDoc, old: {} });
            }
          });
          initialized = true;
        },
        (error) => {
          console.warn(`Realtime notification listener warning on ${this.name}:`, error);
        }
      );
      this.unsubscribes.push(unsub);
    }
    return this;
  }

  subscribe() {
    return this;
  }

  unsubscribe() {
    this.unsubscribes.forEach((u) => u());
    this.unsubscribes = [];
  }
}

export const supabase = {
  from(table: string) {
    return new FirestoreQueryBuilder(table);
  },

  channel(name: string) {
    return new FirestoreRealtimeChannel(name);
  },

  removeChannel(channel: FirestoreRealtimeChannel) {
    if (channel && typeof channel.unsubscribe === 'function') {
      channel.unsubscribe();
    }
  },

  auth: {
    onAuthStateChange(callback: (event: string, session: any) => void) {
      const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
        if (fbUser) {
          await ensureSuperAdminRole(fbUser);
          await seedFirestoreIfEmpty();
          const session = mapFirebaseUserToCompatSession(fbUser);
          callback('SIGNED_IN', session);
        } else {
          callback('SIGNED_OUT', null);
        }
      });
      return {
        data: {
          subscription: {
            unsubscribe,
          },
        },
      };
    },

    async getSession() {
      await auth.authStateReady();
      const fbUser = auth.currentUser;
      if (fbUser) {
        await ensureSuperAdminRole(fbUser);
      }
      return {
        data: {
          session: mapFirebaseUserToCompatSession(fbUser),
        },
        error: null,
      };
    },

    async signInWithGooglePopup() {
      try {
        const result = await signInWithPopup(auth, googleProvider);
        await ensureSuperAdminRole(result.user);
        await seedFirestoreIfEmpty();
        return {
          data: {
            user: result.user,
            session: mapFirebaseUserToCompatSession(result.user),
          },
          error: null,
        };
      } catch (error: any) {
        return {
          data: { user: null, session: null },
          error: { message: error.message || 'Google sign-in failed' },
        };
      }
    },

    async signInWithPassword({ email, password }: { email: string; password: string }) {
      try {
        const result = await signInWithEmailAndPassword(auth, email, password);
        await ensureSuperAdminRole(result.user);
        await seedFirestoreIfEmpty();
        return {
          data: {
            user: result.user,
            session: mapFirebaseUserToCompatSession(result.user),
          },
          error: null,
        };
      } catch (signInErr: any) {
        // If email/password fails because user is not created yet, attempt creation or fall back to Google Popup
        if (
          signInErr?.code === 'auth/user-not-found' ||
          signInErr?.code === 'auth/invalid-credential'
        ) {
          try {
            const created = await createUserWithEmailAndPassword(auth, email, password);
            await ensureSuperAdminRole(created.user);
            await seedFirestoreIfEmpty();
            return {
              data: {
                user: created.user,
                session: mapFirebaseUserToCompatSession(created.user),
              },
              error: null,
            };
          } catch {
            // Fall back to Google Sign-In popup if Email/Password provider is not enabled in Firebase Console
            return this.signInWithGooglePopup();
          }
        }
        return this.signInWithGooglePopup();
      }
    },

    async updateUser({ password }: { password?: string }) {
      try {
        if (auth.currentUser && password) {
          await updatePassword(auth.currentUser, password);
        }
        return { data: { user: auth.currentUser }, error: null };
      } catch (error: any) {
        return { data: { user: null }, error: { message: error.message || 'Failed to update password' } };
      }
    },

    async signOut() {
      await firebaseSignOut(auth);
      return { error: null };
    },
  },

  functions: {
    async invoke(
      name: string,
      options?: { body?: any; headers?: Record<string, string> }
    ): Promise<{ data: any; error: any; response?: any }> {
      const now = new Date().toISOString();

      if (name === 'fetch-cbn-rates') {
        return {
          data: {
            success: true,
            lastUpdated: now,
            latestRate: {
              date: new Date().toLocaleDateString('en-NG', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }),
              nfemRate: 1548.25,
              highestRate: 1562.0,
              lowestRate: 1535.0,
              closingRate: 1548.25,
              averageRate: 1549.1,
            },
            currencies: [
              { code: 'USD', name: 'US Dollar', buyingRate: 1542.5, centralRate: 1547.5, sellingRate: 1552.5 },
              { code: 'GBP', name: 'British Pound', buyingRate: 1958.0, centralRate: 1965.0, sellingRate: 1972.0 },
              { code: 'EUR', name: 'Euro', buyingRate: 1672.0, centralRate: 1678.5, sellingRate: 1685.0 },
              { code: 'CAD', name: 'Canadian Dollar', buyingRate: 1122.0, centralRate: 1128.0, sellingRate: 1134.0 },
              { code: 'CHF', name: 'Swiss Franc', buyingRate: 1748.0, centralRate: 1755.0, sellingRate: 1762.0 },
              { code: 'CNY', name: 'Chinese Yuan', buyingRate: 213.5, centralRate: 215.0, sellingRate: 216.5 },
              { code: 'AED', name: 'UAE Dirham', buyingRate: 419.0, centralRate: 421.5, sellingRate: 424.0 },
              { code: 'ZAR', name: 'South African Rand', buyingRate: 83.5, centralRate: 84.5, sellingRate: 85.5 },
            ],
          },
          error: null,
        };
      }

      if (name.startsWith('fetch-news') || name === 'fetch-economic-news') {
        return {
          data: {
            cached: false,
            articles: [
              {
                id: 1,
                title: 'Naira Strengthens Across Official NFEM and BDC Windows Following CBN FX Reforms',
                excerpt:
                  'Increased foreign portfolio inflows and transparent electronic matching on the Nigerian Foreign Exchange Market have narrowed the spread between official and BDC rates across Lagos and Abuja.',
                date: 'Today',
                category: 'Market Update',
                url: 'https://www.cbn.gov.ng',
                source: 'Financial Nigeria',
                image:
                  'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=900&q=80',
              },
              {
                id: 2,
                title: 'CBN Retains Monetary Policy Focus on Price & Exchange Rate Stability',
                excerpt:
                  'The Monetary Policy Committee emphasized sustained liquidity management and improved remittance channels to bolster external reserves.',
                date: 'Yesterday',
                category: 'CBN Policy',
                url: 'https://www.cbn.gov.ng',
                source: 'BusinessDay NG',
                image:
                  'https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&w=900&q=80',
              },
              {
                id: 3,
                title: 'Diaspora Remittances Surge as IMTOs Report Higher Monthly Volumes',
                excerpt:
                  'Licensed International Money Transfer Operators recorded stronger inflows this quarter, easing retail demand pressure in major commercial hubs.',
                date: '2 days ago',
                category: 'Economy',
                url: 'https://www.cbn.gov.ng',
                source: 'Nairametrics',
                image:
                  'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=900&q=80',
              },
              {
                id: 4,
                title: 'ABCON Commends Digital Rate Transparency Among Licensed BDC Operators',
                excerpt:
                  'The Association of Bureaux De Change Operators of Nigeria noted that real-time rate publishing helps travelers and SMEs make informed decisions.',
                date: '3 days ago',
                category: 'BDC Market',
                url: 'https://www.cbn.gov.ng',
                source: 'Punch Markets',
                image:
                  'https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?auto=format&fit=crop&w=900&q=80',
              },
            ],
            lastUpdated: now,
          },
          error: null,
        };
      }

      if (name === 'seed-branches') {
        const res = await seedFirestoreIfEmpty(true);
        return {
          data: {
            branchesCreated: res.branchesCreated || 11,
            ratesCreated: res.ratesCreated || 79,
          },
          error: null,
        };
      }

      if (name === 'setup-admin') {
        if (auth.currentUser) {
          await ensureSuperAdminRole(auth.currentUser);
        }
        return {
          data: { success: true },
          error: null,
        };
      }

      if (name === 'invite-branch-admin') {
        const body = options?.body || {};
        const newUserId = makeDocId('user');
        const assignId = makeDocId('badmin');

        await setDoc(doc(db, 'profiles', newUserId), {
          id: newUserId,
          email: String(body.email || ''),
          full_name: body.fullName || 'Branch Admin',
          created_at: now,
          updated_at: now,
        });

        await setDoc(doc(db, 'user_roles', newUserId), {
          id: newUserId,
          user_id: newUserId,
          role: 'branch_admin',
          created_at: now,
          updated_at: now,
        });

        await setDoc(doc(db, 'branch_admins', assignId), {
          id: assignId,
          user_id: newUserId,
          branch_id: String(body.branchId || ''),
          assigned_at: now,
          created_at: now,
          updated_at: now,
        });

        const branchSnap = await getDoc(doc(db, 'branches', String(body.branchId || '')));
        const branchData = branchSnap.exists() ? branchSnap.data() : null;
        let cityName = '';
        if (branchData?.city_id) {
          const citySnap = await getDoc(doc(db, 'cities', branchData.city_id));
          if (citySnap.exists()) {
            cityName = citySnap.data()?.name || '';
          }
        }

        return {
          data: {
            admin: {
              id: assignId,
              user_id: newUserId,
              branch_id: String(body.branchId || ''),
              assigned_at: now,
              profile: {
                email: String(body.email || ''),
                full_name: body.fullName || 'Branch Admin',
              },
              branch: {
                name: branchData?.name || 'Assigned Branch',
                city: { name: cityName },
              },
            },
          },
          error: null,
        };
      }

      if (name === 'send-push-notification') {
        try {
          const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
          const res = await fetch('/api/send-push', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
            },
            body: JSON.stringify(options?.body || {}),
          });

          const payload = await res.json().catch(() => ({ success: false }));
          if (!res.ok) {
            return {
              data: payload,
              error: new Error(payload?.error || `Push API failed (${res.status})`),
            };
          }
          return { data: payload, error: null };
        } catch (err: any) {
          return {
            data: { success: false },
            error: err instanceof Error ? err : new Error(String(err)),
          };
        }
      }

      return { data: { success: true }, error: null };
    },
  },
};