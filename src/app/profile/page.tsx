"use client";

import { useEffect, useMemo, useState } from 'react';
import {
  User,
  Mail,
  Shield,
  Calendar,
  Key,
  UserCircle,
  Loader2,
  Music2,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import { useDoc, useFirestore, useUser } from '@/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';

type TikTokStatus = {
  connected: boolean;
  displayName?: string;
  avatarUrl?: string;
  connectedAt?: string | null;
};

export default function ProfilePage() {
  const db = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [isUpdating, setIsUpdating] = useState(false);
  const [tiktokStatus, setTiktokStatus] = useState<TikTokStatus | null>(null);
  const [tiktokLoading, setTiktokLoading] = useState(true);
  const [tiktokConnecting, setTiktokConnecting] = useState(false);

  const userDocRef = useMemo(
    () => (db && user ? doc(db, 'users', user.uid) : null),
    [db, user]
  );

  const { data: userData, loading } = useDoc(userDocRef);

  const [name, setName] = useState(userData?.name || '');

  useEffect(() => {
    if (userData?.name !== undefined) {
      setName(userData.name || '');
    }
  }, [userData?.name]);

  useEffect(() => {
    let cancelled = false;

    const loadTikTokStatus = async () => {
      if (!user) {
        if (!cancelled) {
          setTiktokStatus(null);
          setTiktokLoading(false);
        }
        return;
      }

      setTiktokLoading(true);

      try {
        const idToken = await user.getIdToken();

        const response = await fetch('/api/tiktok/status', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
          cache: 'no-store',
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.message || 'Could not check TikTok connection.'
          );
        }

        if (!cancelled) {
          setTiktokStatus(data);
        }
      } catch (error) {
        console.error('TikTok status check failed:', error);

        if (!cancelled) {
          setTiktokStatus(null);
        }
      } finally {
        if (!cancelled) {
          setTiktokLoading(false);
        }
      }
    };

    void loadTikTokStatus();

    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get('tiktok');

    if (!result) return;

    if (result === 'connected') {
      toast({
        title: 'TikTok Connected',
        description: 'Your TikTok account has been connected successfully.',
      });
    } else if (result === 'cancelled') {
      toast({
        variant: 'destructive',
        title: 'TikTok Connection Cancelled',
        description: 'TikTok account connection was cancelled.',
      });
    } else if (result === 'expired_or_invalid_state') {
      toast({
        variant: 'destructive',
        title: 'TikTok Connection Expired',
        description: 'Please try connecting your TikTok account again.',
      });
    } else if (result === 'token_failed') {
      toast({
        variant: 'destructive',
        title: 'TikTok Connection Failed',
        description: 'TikTok authorization could not be completed.',
      });
    } else if (result === 'profile_failed') {
      toast({
        variant: 'destructive',
        title: 'TikTok Profile Error',
        description: 'TikTok profile information could not be retrieved.',
      });
    } else if (result === 'not_configured') {
      toast({
        variant: 'destructive',
        title: 'TikTok Not Configured',
        description: 'TikTok connection is not configured yet.',
      });
    } else if (result === 'connection_failed') {
      toast({
        variant: 'destructive',
        title: 'TikTok Connection Failed',
        description: 'Something went wrong while connecting TikTok.',
      });
    }

    window.history.replaceState({}, '', '/profile');
  }, [toast]);

  const handleConnectTikTok = async () => {
    if (!user) {
      toast({
        variant: 'destructive',
        title: 'Login Required',
        description: 'Please log in before connecting TikTok.',
      });
      return;
    }

    setTiktokConnecting(true);

    try {
      const idToken = await user.getIdToken();

      const response = await fetch('/api/tiktok/connect', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        cache: 'no-store',
      });

      const data = await response.json();

      if (!response.ok || !data.authorizeUrl) {
        throw new Error(
          data.message || 'Could not start TikTok connection.'
        );
      }

      window.location.href = data.authorizeUrl;
    } catch (error: any) {
      console.error('TikTok connection initialization failed:', error);

      toast({
        variant: 'destructive',
        title: 'TikTok Connection Failed',
        description:
          error?.message ||
          'Could not start TikTok connection. Please try again.',
      });

      setTiktokConnecting(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userDocRef) return;

    setIsUpdating(true);

    try {
      await updateDoc(userDocRef, { name });

      toast({
        title: 'Profile Updated',
        description: 'Your display name has been changed.',
      });
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Update Failed',
        description: 'Could not save profile changes.',
      });
    } finally {
      setIsUpdating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader2 className="animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-12 max-w-4xl">
      <div className="flex items-center gap-4 mb-8">
        <div className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center text-primary border-2 border-primary/20 shadow-inner">
          <User className="h-8 w-8" />
        </div>

        <div>
          <h1 className="text-3xl font-black font-headline">My Account</h1>
          <p className="text-muted-foreground font-bold uppercase tracking-widest text-[10px]">
            Manage your S.O.J VTU profile
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-1 space-y-6">
          <Card className="border-none ring-1 ring-border shadow-sm">
            <CardHeader className="bg-muted/30 border-b">
              <CardTitle className="text-sm uppercase tracking-wider font-black">
                Account Info
              </CardTitle>
            </CardHeader>

            <CardContent className="p-6 space-y-4">
              <div className="space-y-1">
                <Label className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                  Email Address
                </Label>

                <div className="flex items-center gap-2 text-sm font-bold">
                  <Mail className="h-4 w-4 text-primary" />
                  {userData?.email}
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                  Account Status
                </Label>

                <div className="flex items-center gap-2 text-sm font-bold text-green-600">
                  <Shield className="h-4 w-4" />
                  Verified User
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                  Joined On
                </Label>

                <div className="flex items-center gap-2 text-sm font-bold">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  {userData?.createdAt
                    ? new Date(userData.createdAt).toLocaleDateString()
                    : 'N/A'}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-2 space-y-6">
          <Card className="border-none ring-1 ring-border shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserCircle className="h-5 w-5 text-primary" />
                Personal Information
              </CardTitle>

              <CardDescription>
                Update your public display name
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={handleUpdateProfile} className="space-y-4">
                <div className="space-y-2">
                  <Label>Full Name</Label>

                  <Input
                    placeholder="Enter your name"
                    defaultValue={userData?.name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>

                <Button disabled={isUpdating} className="font-bold">
                  {isUpdating && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Save Changes
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-none ring-1 ring-border shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Music2 className="h-5 w-5 text-primary" />
                TikTok
              </CardTitle>

              <CardDescription>
                Connect your TikTok account to use TikTok creator services on
                VirtuLink.
              </CardDescription>
            </CardHeader>

            <CardContent>
              {tiktokLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Checking TikTok connection...
                </div>
              ) : tiktokStatus?.connected ? (
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-xl border bg-muted/20 p-4">
                  <div className="flex items-center gap-3">
                    {tiktokStatus.avatarUrl ? (
                      <img
                        src={tiktokStatus.avatarUrl}
                        alt=""
                        className="h-12 w-12 rounded-full object-cover ring-2 ring-primary/10"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                        <Music2 className="h-6 w-6" />
                      </div>
                    )}

                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-bold">
                          {tiktokStatus.displayName || 'TikTok Account'}
                        </p>

                        <CheckCircle2 className="h-4 w-4 text-green-600" />
                      </div>

                      <p className="text-xs text-muted-foreground">
                        TikTok account connected
                      </p>
                    </div>
                  </div>

                  <Button variant="outline" disabled>
                    <CheckCircle2 className="h-4 w-4" />
                    Connected
                  </Button>
                </div>
              ) : (
                <div className="rounded-xl border bg-muted/20 p-5 space-y-4">
                  <div>
                    <p className="font-bold">Connect your TikTok account</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Authorize VirtuLink to connect to your TikTok account.
                    </p>
                  </div>

                  <Button
                    onClick={handleConnectTikTok}
                    disabled={tiktokConnecting || !user}
                    className="font-bold"
                  >
                    {tiktokConnecting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Music2 className="h-4 w-4" />
                    )}
                    {tiktokConnecting
                      ? 'Connecting...'
                      : 'Connect TikTok'}
                    {!tiktokConnecting && (
                      <ExternalLink className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-none ring-1 ring-border shadow-sm bg-red-50/20 border-red-100">
            <CardHeader>
              <CardTitle className="text-red-700 flex items-center gap-2">
                <Key className="h-5 w-5" />
                Security
              </CardTitle>

              <CardDescription>
                Change your login credentials
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground italic">
                Need to change your password? Click the button below to receive
                a reset link in your email.
              </p>

              <Button
                variant="outline"
                className="border-red-200 text-red-700 hover:bg-red-50 font-bold"
              >
                Send Password Reset Email
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
