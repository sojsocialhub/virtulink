"use client";

import { useEffect, useState } from "react";
import { doc, collection, query, updateDoc, where } from "firebase/firestore";
import {
  useFirestore,
  useUser,
  useDoc,
  useCollection,
  useMemoFirebase
} from "@/firebase";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import Link from "next/link";

export default function BoostOrdersPage() {
  const db = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const [syncing, setSyncing] = useState(false);

  const userDocRef = useMemoFirebase(
    () => (db && user ? doc(db, "users", user.uid) : null),
    [db, user]
  );

  const { data: userData, loading: loadingUser } = useDoc(userDocRef);

  const isAdmin = userData?.role === "admin";

  const ordersQuery = useMemoFirebase(() => {
    if (!db || !isAdmin) return null;

    return query(collection(db, "boost_orders"));
  }, [db, isAdmin]);

  const { data: orders, loading } = useCollection(ordersQuery);

  const transactionsQuery = useMemoFirebase(() => {
    if (!db || !isAdmin) return null;

    return query(
      collection(db, "transactions"),
      where("type", "==", "boost")
    );
  }, [db, isAdmin]);

  const { data: boostTransactions } =
    useCollection(transactionsQuery);

  const syncOrders = async (showToast = true) => {
    if (syncing) return;
    setSyncing(true);

    try {
      const response = await fetch("/api/boost/sync", {
        method: "GET",
        cache: "no-store"
      });
      const result = await response.json();

      if (!response.ok || !result.status) {
        throw new Error(result.message || "Unable to sync BOOST orders.");
      }

      if (showToast) {
        toast({
          title: "SMMSOC Sync Complete",
          description: `Checked ${result.checked || 0}, updated ${result.updated || 0}, refunded ${result.refundedCount || 0} (₦${Number(result.refundedTotal || 0).toLocaleString()})`
        });
      }
    } catch (error: any) {
      if (showToast) {
        toast({
          variant: "destructive",
          title: "Sync Failed",
          description: error.message || "Unable to sync with SMMSOC."
        });
      }
    }

    setSyncing(false);
  };

  useEffect(() => {
    if (!db || !isAdmin) return;
    syncOrders(false);
    const timer = setInterval(() => {
      syncOrders(false);
    }, 60000);
    return () => clearInterval(timer);
  }, [db, isAdmin]);

  const updateStatus = async (
    orderId: string,
    status: string,
    transactionId?: string
  ) => {
    if (!db) return;

    try {
      await updateDoc(
        doc(db, "boost_orders", orderId),
        {
          status
        }
      );

      if (transactionId) {
        await updateDoc(
          doc(db, "transactions", transactionId),
          {
            status
          }
        );
      }

      toast({
        title: "Order Updated",
        description: `Order status changed to ${status}.`
      });

    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Update Failed",
        description: error.message || "Unable to update order."
      });
    }
  };

  if (loadingUser) {
    return (
      <div className="p-6">
        Loading...
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="p-6">
        Admin access required.
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">

      <div className="flex flex-col sm:flex-row justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            Manage customer social media growth orders
          </p>

          <h1 className="text-3xl font-black">
            BOOST Orders 🚀
          </h1>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => syncOrders(true)}
            disabled={syncing}
          >
            {syncing ? "Syncing..." : "Sync SMMSOC Status Now"}
          </Button>

          <Link href="/admin/boost">
            <Button variant="outline">
              ← BOOST Services
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">

        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">
              Total Orders
            </p>
            <p className="text-2xl font-black">
              {orders?.length || 0}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">
              Pending
            </p>
            <p className="text-2xl font-black">
              {orders?.filter(
                (order: any) =>
                  String(order.status).toLowerCase() === "pending"
              ).length || 0}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">
              Processing / In Progress
            </p>
            <p className="text-2xl font-black">
              {orders?.filter((order: any) => {
                const s = String(order.status).toLowerCase();
                return s === "processing" || s === "in progress" || s === "in_progress";
              }).length || 0}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">
              Completed
            </p>
            <p className="text-2xl font-black">
              {orders?.filter(
                (order: any) =>
                  String(order.status).toLowerCase() === "completed"
              ).length || 0}
            </p>
          </CardContent>
        </Card>

      </div>

      {loading && (
        <p className="text-muted-foreground">
          Loading BOOST orders...
        </p>
      )}

      {!loading && (!orders || orders.length === 0) && (
        <Card>
          <CardContent className="p-10 text-center">
            <p className="text-lg font-bold">
              No BOOST orders yet 🚀
            </p>

            <p className="text-sm text-muted-foreground mt-2">
              Customer orders will appear here automatically.
            </p>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4">

        {orders?.map((order: any) => {
          const matchingTransaction = boostTransactions?.find(
            (transaction: any) => transaction.purchaseId === order.id
          );

          return (
          <Card key={order.id}>

            <CardHeader>
              <div className="flex flex-col sm:flex-row justify-between gap-3">

                <div>
                  <CardTitle>
                    {order.platform} — {order.service}
                  </CardTitle>

                  <p className="text-sm text-muted-foreground mt-1">
                    {order.userEmail || "Customer"}
                  </p>
                </div>

                <div className="font-black">
                  ₦{Number(order.amount || 0).toLocaleString()}
                </div>

              </div>
            </CardHeader>

            <CardContent className="space-y-4">

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">

                <div>
                  <p className="text-muted-foreground">
                    Quantity
                  </p>
                  <b>{order.quantity}</b>
                </div>

                <div>
                  <p className="text-muted-foreground">
                    Delivery
                  </p>
                  <b>{order.deliveryTime || "-"}</b>
                </div>

                <div>
                  <p className="text-muted-foreground">
                    Status
                  </p>
                  <b>{order.status || "Pending"}</b>
                </div>

                <div>
                  <p className="text-muted-foreground">
                    Reference
                  </p>
                  <b className="text-xs">
                    {order.reference}
                  </b>
                </div>

              </div>

              <div>
                <p className="text-sm text-muted-foreground mb-1">
                  Target Link
                </p>

                <a
                  href={order.targetLink}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm font-bold text-primary break-all underline"
                >
                  {order.targetLink}
                </a>
              </div>

              {order.comments && (
                <div>
                  <p className="text-sm text-muted-foreground">
                    Customer Comments
                  </p>

                  <p className="text-sm">
                    {order.comments}
                  </p>
                </div>
              )}

              {order.refunded === true && (
                <div className="rounded-md bg-green-50 p-3 text-sm text-green-800 border border-green-200">
                  Refunded to customer wallet: <b>₦{Number(order.refundAmount || 0).toLocaleString()}</b>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2">

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateStatus(
                      order.id,
                      "Pending",
                      matchingTransaction?.id
                    )
                  }
                >
                  Pending
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateStatus(
                      order.id,
                      "Processing",
                      matchingTransaction?.id
                    )
                  }
                >
                  Processing
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateStatus(
                      order.id,
                      "In Progress",
                      matchingTransaction?.id
                    )
                  }
                >
                  In Progress
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateStatus(
                      order.id,
                      "Partial",
                      matchingTransaction?.id
                    )
                  }
                >
                  Partial
                </Button>

                <Button
                  size="sm"
                  onClick={() =>
                    updateStatus(
                      order.id,
                      "Completed",
                      matchingTransaction?.id
                    )
                  }
                >
                  Completed
                </Button>

                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() =>
                    updateStatus(
                      order.id,
                      "Cancelled",
                      matchingTransaction?.id
                    )
                  }
                >
                  Cancelled
                </Button>

              </div>

            </CardContent>

          </Card>
          );
        })}

      </div>

    </div>
  );
}
