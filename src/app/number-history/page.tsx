'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Hash, Loader2, Smartphone, Clock } from 'lucide-react';
import { useUser, useFirestore } from '@/firebase';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export default function NumberHistoryPage() {
  const { user } = useUser();
  const db = useFirestore();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!db || !user) return;
    
    // Removed orderBy to bypass the index requirement
    const q = query(
      collection(db, 'no1verify_sms_rentals'),
      where('userId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(q, (snap) => {
      const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      
      // Sort in JS (newest first)
      items.sort((a: any, b: any) => {
        const dateA = a.createdAt?.toDate?.()?.getTime() || 0;
        const dateB = b.createdAt?.toDate?.()?.getTime() || 0;
        return dateB - dateA;
      });

      setOrders(items);
      setLoading(false);
    }, (err) => {
      console.error(err);
      setError(err.message);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [db, user]);

  return (
    <div className="container mx-auto px-4 py-8 max-w-3xl">
      <Link href="/dashboard" className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-primary mb-6">
        <ChevronLeft className="mr-1 h-4 w-4" /> Back to Dashboard
      </Link>

      <header className="mb-8">
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <Hash className="h-8 w-8 text-primary" /> Number History
        </h1>
        <p className="text-muted-foreground">All your purchased virtual numbers.</p>
      </header>

      {error && <div className="bg-red-100 text-red-700 p-4 rounded mb-4">{error}</div>}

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
            const isActive = o.status === 'active' || o.status === 'waiting_code';
            const isCancelled = o.status === 'cancelled' || o.status === 'failed';
            const isCompleted = o.smsCode || o.status === 'completed' || o.status === 'code_received';
            
            const createdAt = o.createdAt?.toDate?.() || new Date();
            
            return (
              <Card key={o.id}>
                <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className={`p-3 rounded-full ${isCompleted ? 'bg-green-100 text-green-600' : isCancelled ? 'bg-red-100 text-red-600' : 'bg-primary/10 text-primary'}`}>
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
                  
                  <div className="flex flex-col sm:items-end gap-2 text-left sm:text-right">
                    <Badge variant={isCompleted ? 'default' : isCancelled ? 'destructive' : 'secondary'} className={isCompleted ? 'bg-green-600' : ''}>
                      {isCompleted ? 'COMPLETED' : o.status.toUpperCase()}
                    </Badge>
                    {o.price && <span className="text-sm font-medium">₦{o.price}</span>}
                    {o.refunded && <span className="text-xs text-green-600 font-bold">Refunded</span>}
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
