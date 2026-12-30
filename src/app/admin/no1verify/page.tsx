'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2, Search, ShieldCheck, Save } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { useFirestore, useUser, useDoc, useMemoFirebase } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type CatalogItem = {
  id: number;
  title: string;
  category: string;
  cost: number;
  fixedPrice: number | null;
  defaultSelling: number;
  stock: number;
  outOfStock: boolean;
};

export default function No1VerifyPricingPage() {
  const db = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const userDocRef = useMemoFirebase(() => (db && user ? doc(db, 'users', user.uid) : null), [db, user]);
  const { data: userData, loading: loadingProfile } = useDoc(userDocRef);
  const isAdmin = userData?.role === 'admin';

  const [markup, setMarkup] = useState('30');
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [savingMarkup, setSavingMarkup] = useState(false);
  const [pending, setPending] = useState<any[]>([]);
  const [busyId, setBusyId] = useState('');

  const loadCatalog = useCallback(async (pageNum: number, q: string) => {
    if (!user) return;
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/no1verify/admin-catalog?page=${pageNum}&q=${encodeURIComponent(q)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.status) {
        setItems(data.items || []);
        setTotalPages(Math.max(1, Number(data.pagination?.totalPages || 1)));
        const priceMap: Record<string, string> = {};
        for (const item of data.items || []) {
          priceMap[String(item.id)] = item.fixedPrice !== null ? String(item.fixedPrice) : '';
        }
        setPrices(priceMap);
      } else {
        toast({ variant: 'destructive', title: 'Catalog error', description: data.message || 'Unable to load catalog.' });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Catalog error', description: err?.message || 'Unable to load catalog.' });
    } finally {
      setLoading(false);
    }
  }, [user, toast]);

  useEffect(() => {
    if (!user || !isAdmin) return;
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/no1verify/pricing', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const data = await res.json();
        if (data.status && data.settings) {
          setMarkup(String(data.settings.markupPercent ?? 30));
        }
      } catch {}
    })();
    loadCatalog(1, '');
  }, [user, isAdmin, loadCatalog]);

  const loadPending = async () => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/no1verify/admin-orders', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.status) setPending(data.orders || []);
    } catch {}
  };

  useEffect(() => { if (user && isAdmin) loadPending(); }, [user, isAdmin]);

  const getCurrentNumericOverrides = async (): Promise<Record<string, number>> => {
    if (!db) return {};
    const snap = await getDoc(doc(db, 'no1verify_settings', 'pricing'));
    const existing = snap.data()?.overrides || {};
    const numeric: Record<string, number> = {};
    for (const [key, val] of Object.entries(existing)) {
      if (/^\d+$/.test(key)) numeric[key] = Number(val);
    }
    return numeric;
  };

  const saveMarkup = async () => {
    if (!user) return;
    const pct = Number(markup);
    if (!Number.isFinite(pct) || pct < 0 || pct > 1000) {
      toast({ variant: 'destructive', title: 'Invalid markup', description: 'Enter 0 to 1000.' });
      return;
    }
    setSavingMarkup(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/no1verify/pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ markupPercent: pct, overrides: await getCurrentNumericOverrides() }),
      });
      const data = await res.json();
      if (!data.status) throw new Error(data.message || 'Save failed.');
      toast({ title: 'Markup saved', description: `Default markup is now ${pct}%.` });
      loadCatalog(page, activeSearch);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Could not save', description: err?.message || 'Try again.' });
    } finally {
      setSavingMarkup(false);
    }
  };

  const saveProductPrice = async (item: CatalogItem) => {
    if (!user || !db) return;
    const raw = (prices[String(item.id)] || '').trim();
    const priceNum = raw === '' ? null : Number(raw);
    if (priceNum !== null && (!Number.isFinite(priceNum) || priceNum <= 0)) {
      toast({ variant: 'destructive', title: 'Invalid price', description: 'Enter a positive number or leave blank to use markup.' });
      return;
    }
    setSavingId(String(item.id));
    try {
      const token = await user.getIdToken();
      const numericOverrides = await getCurrentNumericOverrides();
      if (priceNum === null) {
        delete numericOverrides[String(item.id)];
      } else {
        numericOverrides[String(item.id)] = priceNum;
      }
      const res = await fetch('/api/no1verify/pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ markupPercent: Number(markup), overrides: numericOverrides }),
      });
      const data = await res.json();
      if (!data.status) throw new Error(data.message || 'Save failed.');
      toast({ title: priceNum === null ? 'Reset to markup' : `Price saved: ₦${priceNum.toLocaleString()}` });
      setItems((prev) => prev.map((it) => it.id === item.id ? { ...it, fixedPrice: priceNum } : it));
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Save failed', description: err?.message || 'Try again.' });
    } finally {
      setSavingId('');
    }
  };

  const runSearch = () => {
    setPage(1);
    setActiveSearch(searchInput);
    loadCatalog(1, searchInput);
  };

  const goPrev = () => {
    if (page > 1 && !loading) {
      const p = page - 1;
      setPage(p);
      loadCatalog(p, activeSearch);
    }
  };

  const goNext = () => {
    if (page < totalPages && !loading) {
      const p = page + 1;
      setPage(p);
      loadCatalog(p, activeSearch);
    }
  };

  const act = async (orderId: string, action: 'resolve' | 'refund') => {
    if (!user) return;
    if (action === 'refund' && !window.confirm('Refund this customer? Only do this if the account was NOT delivered.')) return;
    setBusyId(orderId);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/no1verify/admin-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ orderId, action }),
      });
      const data = await res.json();
      toast({ variant: data.status ? 'default' : 'destructive', title: data.status ? 'Done' : 'Not completed', description: data.message });
      await loadPending();
    } catch {
      toast({ variant: 'destructive', title: 'Error', description: 'Could not reach the server.' });
    } finally {
      setBusyId('');
    }
  };

  if (loadingProfile) {
    return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-10 w-10 animate-spin text-primary" /></div>;
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen p-10 text-center">
        <ShieldCheck className="mx-auto h-16 w-16 text-destructive" />
        <h1 className="mt-4 text-2xl font-black">Access Denied</h1>
        <p className="mt-2 text-muted-foreground">This area is reserved for administrators.</p>
        <Link href="/admin"><Button className="mt-6">Back to Admin</Button></Link>
      </div>
    );
  }

  return (
    <div className="container mx-auto max-w-4xl px-4 py-10">
      <Link href="/admin" className="mb-4 inline-flex items-center text-sm font-medium text-muted-foreground hover:text-primary">
        <ArrowLeft className="mr-1 h-4 w-4" />
        Back to Admin Hub
      </Link>

      <h1 className="text-3xl font-black text-primary">Verified Logs Pricing</h1>
      <p className="mb-6 mt-1 text-muted-foreground">Set your price directly on each No1Verify product below. Customer prices update immediately.</p>

      <Card className="mb-6">
        <CardHeader><CardTitle>Default markup (%)</CardTitle></CardHeader>
        <CardContent className="flex items-end gap-3">
          <div className="flex-1">
            <Input type="number" min="0" max="1000" value={markup} onChange={(e) => setMarkup(e.target.value)} />
            <p className="mt-2 text-xs text-muted-foreground">Used only for products where you leave the fixed price blank.</p>
          </div>
          <Button onClick={saveMarkup} disabled={savingMarkup}>
            {savingMarkup ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Save %
          </Button>
        </CardContent>
      </Card>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>All No1Verify Products (ID + Name + Cost)</CardTitle>
          <div className="mt-3 flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search Facebook, TikTok, WhatsApp..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') runSearch(); }}
                className="pl-10"
              />
            </div>
            <Button onClick={runSearch}>Search</Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex justify-center py-10"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
          ) : items.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No products found.</p>
          ) : (
            <div className="space-y-3 max-h-[600px] overflow-y-auto pr-2">
              {items.map((item) => {
                const currentVal = prices[String(item.id)] ?? '';
                const isSaving = savingId === String(item.id);
                const finalPrice = item.fixedPrice !== null ? item.fixedPrice : item.defaultSelling;
                return (
                  <div key={item.id} className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border p-3 bg-card">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-primary">ID: {item.id}</p>
                      <p className="font-bold truncate">{item.title}</p>
                      <p className="text-xs text-muted-foreground">
                        Category: {item.category || '-'} · Cost: <b>₦{item.cost.toLocaleString()}</b> · Current customer price: <b>₦{finalPrice.toLocaleString()}</b>
                        {item.outOfStock ? ' · Out of stock' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Input
                        type="number"
                        placeholder={`Markup: ₦${item.defaultSelling}`}
                        value={currentVal}
                        onChange={(e) => setPrices((prev) => ({ ...prev, [String(item.id)]: e.target.value }))}
                        className="w-32"
                      />
                      <Button size="sm" disabled={isSaving} onClick={() => saveProductPrice(item)}>
                        {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
                      </Button>
                      {item.fixedPrice !== null && (
                        <Button size="sm" variant="ghost" onClick={() => setPrices((prev) => ({ ...prev, [String(item.id)]: '' }))}>
                          Clear
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-4 flex items-center justify-between">
            <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={goPrev}>Previous</Button>
            <span className="text-sm text-muted-foreground">Page {page} of {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages || loading} onClick={goNext}>Next</Button>
          </div>
        </CardContent>
      </Card>

      {pending.length > 0 && (
        <Card className="mb-6 border-amber-300">
          <CardHeader><CardTitle>Orders needing review ({pending.length})</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {pending.map((o) => (
              <div key={o.id} className="rounded-lg border p-3 text-sm">
                <p className="font-bold">{o.title}</p>
                <p className="text-muted-foreground">{o.userEmail} · ₦{Number(o.price).toLocaleString()} · {o.status}</p>
                {o.reason && <p className="mt-1 text-xs text-muted-foreground">{o.reason}</p>}
                <div className="mt-3 flex gap-2">
                  <Button size="sm" disabled={busyId === o.id} onClick={() => act(o.id, 'resolve')}>Resolve</Button>
                  <Button size="sm" variant="outline" disabled={busyId === o.id} onClick={() => act(o.id, 'refund')}>Refund</Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
