'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ChevronLeft, Hash, Loader2, Smartphone, Copy, RefreshCw,
  CheckCircle2, AlertCircle, Info, CreditCard, MessageSquare,
} from 'lucide-react';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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
  // 8-40 chars, alphanumeric+underscore+dash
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
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [sms, setSms] = useState<string[]>([]);
  const [polling, setPolling] = useState(false);

  // Load countries on mount
  useEffect(() => {
    fetch('/api/no1verify/sms/countries', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.status && Array.isArray(d.countries)) {
          setCountries(d.countries);
        } else {
          toast({ variant: 'destructive', title: 'Unable to load countries' });
        }
      })
      .catch(() => toast({ variant: 'destructive', title: 'Unable to load countries' }))
      .finally(() => setLoadingCountries(false));
  }, [toast]);

  // Load services when country changes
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
        } else {
          toast({ variant: 'destructive', title: 'Unable to load services' });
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
    try {
      const token = await user.getIdToken();
      const reference = makeRef();
      const res = await fetch('/api/no1verify/sms/rent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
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
        toast({
          variant: 'destructive',
          title: 'Rental failed',
          description: data.message || 'Please try again or pick another service.',
        });
      }
    } catch (e: any) {
      toast({
        variant: 'destructive',
        title: 'Network error',
        description: 'Please try again.',
      });
    } finally {
      setRenting(false);
    }
  }

  async function handlePollSms() {
    if (!delivery) return;
    setPolling(true);
    try {
      const res = await fetch(`/api/no1verify/sms/rentals/${delivery.activationId}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.status && data.rental) {
        const msgs: string[] = data.rental.smsMessages || [];
        setSms(msgs);
        if (msgs.length === 0) {
          toast({
            title: 'No SMS yet',
            description: 'Waiting for the code to arrive. Try again in a few seconds.',
          });
        } else {
          toast({ title: `${msgs.length} SMS received` });
        }
      } else {
        toast({ variant: 'destructive', title: 'Unable to fetch SMS' });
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

  return (
    <div className="container mx-auto px-4 py-8 max-w-5xl">
      <Link
        href="/dashboard"
        className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-primary mb-6"
      >
        <ChevronLeft className="mr-1 h-4 w-4" /> Back to Dashboard
      </Link>

      <header className="mb-8">
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <Hash className="h-8 w-8 text-primary" /> Virtual Phone Numbers
        </h1>
        <p className="text-muted-foreground">
          Get instant numbers for SMS verification on WhatsApp, Telegram, Facebook, and more.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* --- LEFT: Selector --- */}
        <Card>
          <CardHeader>
            <CardTitle>Choose your number</CardTitle>
            <CardDescription>Pick a country, then a service. Price includes our fee.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Country */}
            <div>
              <Label htmlFor="country">Country</Label>
              <Input
                className="mb-2 mt-1"
                placeholder="Search countries…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                id="country"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={countryId}
                onChange={(e) => setCountryId(e.target.value)}
                disabled={loadingCountries}
              >
                <option value="">
                  {loadingCountries ? 'Loading countries…' : 'Select a country'}
                </option>
                {filteredCountries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Service */}
            <div>
              <Label htmlFor="service">Service</Label>
              <select
                id="service"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
                disabled={!countryId || loadingServices || services.length === 0}
              >
                <option value="">
                  {!countryId
                    ? 'Pick a country first'
                    : loadingServices
                    ? 'Loading services…'
                    : services.length === 0
                    ? 'No services available'
                    : 'Select a service'}
                </option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} — ₦{s.price.toLocaleString()}
                  </option>
                ))}
              </select>
            </div>

            {/* Price */}
            {selectedService && (
              <div className="flex items-center justify-between rounded-lg bg-primary/5 border border-primary/20 px-4 py-3">
                <span className="text-sm font-medium">Price</span>
                <span className="text-lg font-bold text-primary">
                  ₦{selectedService.price.toLocaleString()}
                </span>
              </div>
            )}

            <Button
              onClick={handleRent}
              disabled={renting || !selectedService}
              className="w-full font-bold"
            >
              {renting ? (
                <>
                  <Loader2 className="animate-spin h-4 w-4 mr-2" /> Renting…
                </>
              ) : (
                <>
                  <CreditCard className="h-4 w-4 mr-2" /> Rent Number
                </>
              )}
            </Button>

            <p className="text-xs text-muted-foreground flex items-start gap-1">
              <Info className="h-3 w-3 mt-0.5 shrink-0" />
              If the supplier is out of stock for this service, you won't be charged. Try another service.
            </p>
          </CardContent>
        </Card>

        {/* --- RIGHT: Delivery / SMS --- */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Smartphone className="h-5 w-5" /> Your number
            </CardTitle>
            <CardDescription>
              {delivery ? 'Use this number to receive your verification code.' : 'Your rented number will appear here.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!delivery ? (
              <div className="text-center py-10 text-muted-foreground">
                <Info className="h-10 w-10 mx-auto mb-2 opacity-40" />
                <p className="text-sm">Rent a number to begin.</p>
              </div>
            ) : (
              <>
                <div className="rounded-lg border border-green-500/30 bg-green-500/5 p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <CheckCircle2 className="h-4 w-4 text-green-600" />
                    <span className="text-sm font-bold text-green-700">Number active</span>
                  </div>
                  <p className="text-xs text-muted-foreground mb-2">{delivery.serviceName}</p>
                  <div className="flex items-center gap-2">
                    <span className="text-xl font-mono font-bold">{delivery.phoneNumber}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => copyToClipboard(delivery.phoneNumber)}
                    >
                      <Copy className="h-3 w-3" />
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">
                    Paid: ₦{delivery.price.toLocaleString()}
                  </p>
                </div>

                <Button
                  onClick={handlePollSms}
                  disabled={polling}
                  variant="outline"
                  className="w-full"
                >
                  {polling ? (
                    <>
                      <Loader2 className="animate-spin h-4 w-4 mr-2" /> Checking…
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-4 w-4 mr-2" /> Check for SMS
                    </>
                  )}
                </Button>

                {sms.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-sm font-bold flex items-center gap-1">
                      <MessageSquare className="h-4 w-4" /> Received SMS ({sms.length})
                    </p>
                    {sms.map((m, i) => (
                      <div key={i} className="rounded-md bg-muted p-3 text-sm font-mono break-words">
                        {m}
                      </div>
                    ))}
                  </div>
                )}

                {sms.length === 0 && (
                  <div className="rounded-md bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-800 flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                    SMS may take 30 seconds to a few minutes. Tap "Check for SMS" periodically.
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
