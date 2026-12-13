'use client';

import { useState, useEffect } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { ChevronLeft, Percent, Loader2, Save } from 'lucide-react';

export default function SmsPricingAdminPage() {
  const db = useFirestore();
  const { toast } = useToast();
  const [markup, setMarkup] = useState('30');
  const [services, setServices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);


  const [countryId, setCountryId] = useState('187'); // US default
  const [search, setSearch] = useState('');

  // Fetch settings and services
  useEffect(() => {
    if (!db) return;
    setLoading(true);
    getDoc(doc(db, 'no1verify_settings', 'pricing')).then(snap => {
      if (snap.exists() && snap.data().markupPercent !== undefined) {
        setMarkup(String(snap.data().markupPercent));
      }
    });
    
    fetch(`/api/no1verify/sms/admin-services?country=${countryId}`)
      .then(r => r.json())
      .then(d => {
        if (d.status) setServices(d.services);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [db, countryId]);

  const filteredServices = (services || []).filter(s => 
    s?.name?.toLowerCase().includes(search.toLowerCase())
  );

  async function saveMarkup() {
    if (!db) return;
    const pct = Number(markup);
    if (isNaN(pct) || pct < 0) return toast({ variant: 'destructive', title: 'Invalid %' });
    await setDoc(doc(db, 'no1verify_settings', 'pricing'), { markupPercent: pct }, { merge: true });
    toast({ title: 'Global Markup Saved!' });
  }

  async function saveOverride(serviceId: string, newPrice: number | null) {
    if (!db) return;
    const settingsRef = doc(db, 'no1verify_settings', 'pricing');
    const snap = await getDoc(settingsRef);
    const current = snap.data() || {};
    const overrides = current.overrides || {};
    const key = `${countryId}:${serviceId}`;

    if (newPrice === null) {
      delete overrides[key];
    } else {
      overrides[key] = newPrice;
    }

    await setDoc(settingsRef, { overrides }, { merge: true });
    toast({ title: 'Service Price Saved!' });
    
    // Refresh list to show new prices
    const updated = services.map(s => 
      s.id === serviceId ? { ...s, customSell: newPrice, finalSell: newPrice === null ? s.defaultSell : newPrice } : s
    );
    setServices(updated);
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <Link href="/admin" className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-primary mb-6">
        <ChevronLeft className="mr-1 h-4 w-4" /> Back to Admin
      </Link>

      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Percent className="h-5 w-5" /> Global SMS Markup</CardTitle>
          <CardDescription>This percentage applies to all services that don't have a custom price.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-end gap-4">
          <div className="flex-1">
            <Label>Markup Percentage (%)</Label>
            <Input type="number" value={markup} onChange={(e) => setMarkup(e.target.value)} className="mt-1" />
          </div>
          <Button onClick={saveMarkup}>Save Global %</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Override Service Prices</CardTitle>
          <CardDescription>Set exact prices for specific services (e.g., WhatsApp US).</CardDescription>
          <div className="mt-4 flex flex-col sm:flex-row gap-2">
            <select className="border p-2 rounded" value={countryId} onChange={e => setCountryId(e.target.value)}>
               <option value="187">United States</option>
               <option value="16">United Kingdom</option>
               <option value="1">Ukraine</option>
               <option value="2">Kazakhstan</option>
               <option value="4">Philippines</option>
               <option value="6">Indonesia</option>
               <option value="8">Kenya</option>
               <option value="19">Nigeria</option>
               <option value="22">India</option>
               <option value="31">South Africa</option>
               <option value="43">Germany</option>
               <option value="54">Mexico</option>
               <option value="73">Brazil</option>
            </select>
            <Input 
              placeholder="Search services..." 
              value={search} 
              onChange={e => setSearch(e.target.value)} 
              className="flex-1"
            />
          </div>
        </CardHeader>
        <CardContent>
          {loading ? <Loader2 className="animate-spin mx-auto" /> : (
            <div className="space-y-4 max-h-[600px] overflow-y-auto pr-2">
              {filteredServices.map(s => (
                <div key={s.id} className="flex items-center gap-4 p-3 border rounded-lg bg-card">
                  <div className="flex-1">
                    <p className="font-bold">{s.name}</p>
                    <p className="text-xs text-muted-foreground">Cost: ₦{s.cost}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input 
                      type="number" 
                      defaultValue={s.customSell !== null ? s.customSell : s.defaultSell}
                      className="w-24"
                      onBlur={(e) => {
                        const val = Number(e.target.value);
                        if (val !== s.customSell) saveOverride(s.id, val);
                      }}
                    />
                    {s.customSell !== null && (
                      <Button variant="ghost" size="sm" onClick={() => saveOverride(s.id, null)}>Reset</Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
