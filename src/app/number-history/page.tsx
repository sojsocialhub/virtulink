'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Hash, Loader2, Smartphone, Clock, CheckCircle2, XCircle } from 'lucide-react';
import { useUser, useFirestore } from '@/firebase';
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';

export default function NumberHistoryPage() {
  const { user } = useUser();
  const db = useFirestore();
  const { toast } = useToast();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db || !user) return;
    
    // Listen to only virtual number rentals
    const q = query(
      collection(db, 'no1verify_sms_rentals'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snap) => {
      const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setOrders(items);
      setLoading(false);
    }, (error) => {
      console.error(error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [db, user]);

  async function handleCancel(order: any) {
    if (!user) return;
    if (!window.confirm('Cancel this number and get a refund?')) return;

    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/no1verify/sms/rentals/${order.activationId}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.status) {
        toast({ title: 'Refunded successfully!' });
      } else {
        toast({ variant: 'destructive', title: 'Cancel failed', description: data.message });
      }
    } catch {
      toast({ variant: 'destructive', title: 'Network error' });
    }
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-3xl">
      <Link href="/dashboard" className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-primary mb-6">
        <ChevronLeft className="mr-1 h-4 w-4" /> Back to Dashboard
      </Link>

      <header className="mb-8">
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <Hash className="h-8 w-8 text-primary" /> Number History
        </h1>
        <p className="text-muted-foreground">All your purchased virtual numbers and their status.</p>
      </header>

      {loading ? (
        <div className="flex justify-center p-20"><Loader2 className="animate-spin h-10 w-10 text-primary" /></div>
      ) : orders.length === 0 ? (
        <div className="text-center py-20 bg-card rounded-2xl border-2 border-dashed">
          <Smartphone className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <h3 className="text-xl font-bold mb-2">No numbers yet</h3>
          <p className="text-muted-foreground mb-4">You haven't rented any virtual numbers.</p>
          <Link href="/purchase/number">
            <button className="bg-primary text-white px-4 py-2 rounded-md font-medium">Rent a number</button>
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((o) => {
            const isActive = o.status === 'active' || o.status === 'processing';
            const isFailed = o.status === 'cancelled' || o.status === 'failed';
            
            // Calculate minutes since creation to see if cancel is allowed
            const createdAt = o.createdAt?.toDate?.() || new Date();
            const minutesOld = (Date.now() - createdAt.getTime()) / 60000;
            const canCancel = isActive && minutesOld < 5 && !o.refunded; // Can cancel within 5 mins

            return (
              <Card key={o.id}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className={`p-3 rounded-full ${isActive ? 'bg-primary/10 text-primary' : isFailed ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-600'}`}>
                      <Smartphone className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="font-bold">{o.serviceName}</p>
                      <p className="font-mono text-lg">{o.phoneNumber || 'Waiting...'}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                        <Clock className="h-3 w-3" /> {createdAt.toLocaleString()}
                      </p>
                    </div>
                  </div>
                  
                  <div className="flex flex-col items-end gap-2">
                    <Badge variant={isActive ? 'default' : isFailed ? 'destructive' : 'secondary'}>
                      {o.status.toUpperCase()}
                    </Badge>
                    {o.refunded && <span className="text-xs text-green-600 font-bold">Refunded</span>}
                    
                    {canCancel && (
                      <button 
                        onClick={() => handleCancel(o)}
                        className="text-xs text-red-600 hover:underline font-medium"
                      >
                        Cancel & Refund
                      </button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
