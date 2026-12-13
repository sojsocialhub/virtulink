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
import { ChevronLeft, Percent } from 'lucide-react';

export default function SmsAdminPage() {
  const db = useFirestore();
  const { toast } = useToast();
  const [markup, setMarkup] = useState('30');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!db) return;
    getDoc(doc(db, 'no1verify_settings', 'pricing')).then(snap => {
      if (snap.exists() && snap.data().markupPercent !== undefined) {
        setMarkup(String(snap.data().markupPercent));
      }
    });
  }, [db]);

  async function save() {
    if (!db) return;
    setLoading(true);
    try {
      const pct = Number(markup);
      if (isNaN(pct) || pct < 0 || pct > 1000) throw new Error('Invalid percentage');
      
      await setDoc(doc(db, 'no1verify_settings', 'pricing'), {
        markupPercent: pct,
        updatedAt: new Date()
      }, { merge: true });
      
      toast({ title: 'Success', description: `Markup set to ${pct}%` });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-2xl">
      <Link href="/admin" className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-primary mb-6">
        <ChevronLeft className="mr-1 h-4 w-4" /> Back to Admin
      </Link>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Percent className="h-5 w-5" /> SMS Pricing Markup</CardTitle>
          <CardDescription>Set your profit margin for virtual numbers. This applies globally to all countries and services.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>Markup Percentage (%)</Label>
            <Input type="number" value={markup} onChange={(e) => setMarkup(e.target.value)} className="mt-1" />
            <p className="text-xs text-muted-foreground mt-2">
              Example: If cost is ₦1,000 and markup is 30%, customer pays ₦1,300 (you keep ₦300).
            </p>
          </div>
          <Button onClick={save} disabled={loading} className="w-full">
            {loading ? 'Saving...' : 'Save Markup'}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
