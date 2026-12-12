'use client';

import { useEffect, useMemo, useState, useRef } from 'react';
import Link from 'next/link';
import {
  ChevronLeft, Hash, Loader2, Smartphone, Copy, RefreshCw,
  CheckCircle2, AlertCircle, Info, CreditCard, MessageSquare,
  Clock, XCircle
} from 'lucide-react';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Country = { id: string; name: string };
type Service = { id: string; name: string; price: number };
type Delivery = {
  activationId: string;
  phoneNumber: string;
  serviceName: string;
  price: number;
};

function makeRef(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `rent_${Date.now().toString(36)}_${rand}`;
}

export default function VirtualNumbersPage() {
  const { user } = useUser();
  const { toast } = useToast();

  const [countries, setCountries] = useState<Country[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [countryId, setCountryId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [search, setSearch] = useState('');
  const [loadingCountries, setLoadingCountries] = useState(true);
  const [loadingServices, setLoadingServices] = useState(false);
  const [renting, setRenting] = useState(false);
  
  // Delivery State
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [sms, setSms] = useState<string[]>([]);
  const [polling, setPolling] = useState(false);
  const [timeLeft, setTimeLeft] = useState(120); // 2 minutes wait time (example)
  
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Load countries
  useEffect(() => {
    fetch('/api/no1verify/sms/countries', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.status && Array.isArray(d.countries)) setCountries(d.countries);
        else toast({ variant: 'destructive', title: 'Unable to load countries' });
      })
      .catch(() => toast({ variant: 'destructive', title: 'Unable to load countries' }))
      .finally(() => setLoadingCountries(false));
  }, [toast]);

  // Load services
  useEffect(() => {
    if (!countryId) {
      setServices([]);
      setServiceId('');
      return;
    }
    let cancelled = false;
    setLoadingServices(true);
    setServices([]);
    setServiceId('');
    fetch(`/api/no1verify/sms/services?country=${countryId}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.status && Array.isArray(d.services)) {
          setServices(d.services);
          if (d.services.length === 0) {
            toast({ title: 'No services for this country', description: 'Try another country.' });
          }
        }
      })
      .catch(() => {
        if (!cancelled) toast({ variant: 'destructive', title: 'Unable to load services' });
      })
      .finally(() => {
        if (!cancelled) setLoadingServices(false);
      });
    return () => { cancelled = true; };
  }, [countryId, toast]);

  const filteredCountries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter((c) => c.name.toLowerCase().includes(q));
  }, [countries, search]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === serviceId),
    [services, serviceId],
  );

  // Timer for the waiting screen
  useEffect(() => {
    if (delivery && sms.length === 0 && timeLeft > 0) {
      timerRef.current = setInterval(() => {
        setTimeLeft((prev) => prev - 1);
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [delivery, sms.length, timeLeft]);

  // Auto-poll for SMS every 5 seconds
  useEffect(() => {
    if (!delivery || sms.length > 0 || timeLeft <= 0) return;
    
    const pollInterval = setInterval(() => {
      fetch(`/api/no1verify/sms/rentals/${delivery.activationId}`, { cache: 'no-store' })
        .then((r) => r.json())
        .then((data) => {
          if (data.status && data.rental && data.rental.smsMessages?.length > 0) {
            setSms(data.rental.smsMessages);
            toast({ title: 'Code received!', description: 'Your verification code has arrived.' });
          }
        })
        .catch(() => {});
    }, 5000);

    return () => clearInterval(pollInterval);
  }, [delivery, sms.length, timeLeft, toast]);

  async function handleRent() {
    if (!user) {
      toast({ variant: 'destructive', title: 'Please sign in', description: 'Log in to rent a number.' });
      return;
    }
    if (!countryId || !serviceId || !selectedService) {
      toast({ variant: 'destructive', title: 'Choose a country and service' });
      return;
    }
    setRenting(true);
    setDelivery(null);
    setSms([]);
    setTimeLeft(120); // Reset timer
    try {
      const token = await user.getIdToken();
      const reference = makeRef();
      const res = await fetch('/api/no1verify/sms/rent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ countryId, serviceId, reference }),
      });
      const data = await res.json();
      if (data.status && data.phoneNumber) {
        setDelivery({
          activationId: data.activationId,
          phoneNumber: data.phoneNumber,
          serviceName: data.serviceName,
          price: data.price,
        });
        toast({ title: 'Number rented!', description: `Use ${data.phoneNumber} to receive your code.` });
      } else {
        toast({ variant: 'destructive', title: 'Rental failed', description: data.message || 'Please try again or pick another service.' });
      }
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Network error', description: 'Please try again.' });
    } finally {
      setRenting(false);
    }
  }

  async function handlePollSms() {
    if (!delivery) return;
    setPolling(true);
    try {
      const res = await fetch(`/api/no1verify/sms/rentals/${delivery.activationId}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.status && data.rental) {
        const msgs: string[] = data.rental.smsMessages || [];
        setSms(msgs);
        if (msgs.length === 0) toast({ title: 'No SMS yet', description: 'Waiting for code...' });
        else toast({ title: `${msgs.length} SMS received` });
      }
    } catch {
      toast({ variant: 'destructive', title: 'Network error' });
    } finally {
      setPolling(false);
    }
  }

  async function copyToClipboard(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: 'Copied!' });
    } catch {
      toast({ variant: 'destructive', title: 'Copy failed' });
    }
  }

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="container mx-auto px-4 py-8 max-w-5xl">
      <Link href="/dashboard" className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-primary mb-6">
        <ChevronLeft className="mr-1 h-4 w-4" /> Back to Dashboard
      </Link>

      <header className="mb-8">
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <Hash className="h-8 w-8 text-primary" /> Virtual Phone Numbers
        </h1>
        <p className="text-muted-foreground">Get instant numbers for SMS verification on WhatsApp, Telegram, Facebook, and more.</p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* LEFT: Selector */}
        <Card className={delivery ? "opacity-50 pointer-events-none" : ""}>
          <CardHeader>
            <CardTitle>Choose your number</CardTitle>
            <CardDescription>Pick a country, then a service. Price includes our fee.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="country">Country</Label>
              <Input className="mb-2 mt-1" placeholder="Search countries…" value={search} onChange={(e) => setSearch(e.target.value)} />
              <select id="country" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={countryId} onChange={(e) => setCountryId(e.target.value)} disabled={loadingCountries}>
                <option value="">{loadingCountries ? 'Loading countries…' : 'Select a country'}</option>
                {filteredCountries.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            <div>
              <Label htmlFor="service">Service</Label>
              <select id="service" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1" value={serviceId} onChange={(e) => setServiceId(e.target.value)} disabled={!countryId || loadingServices || services.length === 0}>
                <option value="">{!countryId ? 'Pick a country first' : loadingServices ? 'Loading services…' : services.length === 0 ? 'No services available' : 'Select a service'}</option>
                {services.map((s) => <option key={s.id} value={s.id}>{s.name} — ₦{s.price.toLocaleString()}</option>)}
              </select>
            </div>

            {selectedService && (
              <div className="flex items-center justify-between rounded-lg bg-primary/5 border border-primary/20 px-4 py-3">
                <span className="text-sm font-medium">Price</span>
                <span className="text-lg font-bold text-primary">₦{selectedService.price.toLocaleString()}</span>
              </div>
            )}

            <Button onClick={handleRent} disabled={renting || !selectedService} className="w-full font-bold">
              {renting ? <><Loader2 className="animate-spin h-4 w-4 mr-2" /> Renting…</> : <><CreditCard className="h-4 w-4 mr-2" /> Rent Number</>}
            </Button>
          </CardContent>
        </Card>

        {/* RIGHT: Delivery / SMS */}
        <Card className="border-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Smartphone className="h-5 w-5" /> Your number</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!delivery ? (
              <div className="text-center py-12 text-muted-foreground">
                <Info className="h-10 w-10 mx-auto mb-2 opacity-40" />
                <p className="text-sm">Rent a number to begin.</p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Number Display */}
                <div className="text-center space-y-2">
                  <p className="text-sm text-muted-foreground font-medium">We're waiting for {delivery.serviceName} to send your verification code.</p>
                  <div className="inline-flex items-center gap-2 bg-muted px-4 py-2 rounded-full border">
                    <span className="text-xl font-mono font-bold tracking-wider">{delivery.phoneNumber}</span>
                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => copyToClipboard(delivery.phoneNumber)}>
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Status Area */}
                {sms.length === 0 ? (
                  <div className="text-center space-y-4 py-6">
                     <div className="relative mx-auto w-16 h-16 flex items-center justify-center">
                        <div className="absolute inset-0 bg-primary/20 rounded-full animate-ping" />
                        <div className="relative bg-primary text-white p-3 rounded-full shadow-lg">
                          <MessageSquare className="h-6 w-6" />
                        </div>
                     </div>
                     <div>
                        <p className="font-bold text-lg animate-pulse text-primary">Waiting for SMS...</p>
                        <p className="text-xs text-muted-foreground">Checking automatically every 5 seconds</p>
                     </div>
                     
                     <Button onClick={handlePollSms} disabled={polling} variant="outline" className="mt-2">
                        {polling ? <><Loader2 className="animate-spin h-4 w-4 mr-2" /> Checking…</> : <><RefreshCw className="h-4 w-4 mr-2" /> Check for code</>}
                     </Button>

                     <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 text-sm flex items-center justify-between">
                        <span className="flex items-center gap-2 text-orange-800 font-medium">
                          <Clock className="h-4 w-4" /> Time remaining
                        </span>
                        <span className="font-mono font-bold text-orange-800">{formatTime(timeLeft)}</span>
                     </div>

                     <Button variant="destructive" className="w-full" disabled={timeLeft > 30}>
                        <XCircle className="h-4 w-4 mr-2" /> 
                        {timeLeft > 30 ? `Cancel available in ${formatTime(timeLeft - 30)}` : 'Cancel and refund'}
                     </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                     <div className="flex items-center gap-2 text-green-600 font-bold bg-green-50 p-3 rounded-lg border border-green-200">
                        <CheckCircle2 className="h-5 w-5" /> Code Received Successfully
                     </div>
                     {sms.map((m, i) => (
                       <div key={i} className="rounded-md bg-muted p-4 text-sm font-mono break-words border">
                         {m}
                       </div>
                     ))}
                     <Button onClick={() => { setDelivery(null); setSms([]); }} className="w-full mt-4" variant="outline">
                        Rent another number
                     </Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
