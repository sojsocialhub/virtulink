"use client";

import { useEffect, useMemo, useState } from "react";
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  query,
  orderBy,
} from "firebase/firestore";

import {
  useFirestore,
  useUser,
  useDoc,
  useCollection,
  useMemoFirebase,
} from "@/firebase";

import { useToast } from "@/hooks/use-toast";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

const popularServices = [
  { platform: "Instagram", service: "Followers", quantity: 1000, costPrice: 800, sellingPrice: 1500, deliveryTime: "1-3 days" },
  { platform: "Instagram", service: "Likes", quantity: 100, costPrice: 150, sellingPrice: 300, deliveryTime: "Instant - 24 hours" },
  { platform: "Instagram", service: "Likes", quantity: 500, costPrice: 500, sellingPrice: 900, deliveryTime: "Instant - 24 hours" },
  { platform: "Instagram", service: "Views", quantity: 1000, costPrice: 100, sellingPrice: 250, deliveryTime: "Instant" },

  { platform: "TikTok", service: "Followers", quantity: 1000, costPrice: 900, sellingPrice: 1600, deliveryTime: "1-3 days" },
  { platform: "TikTok", service: "Likes", quantity: 1000, costPrice: 400, sellingPrice: 800, deliveryTime: "1-2 days" },
  { platform: "TikTok", service: "Views", quantity: 10000, costPrice: 300, sellingPrice: 700, deliveryTime: "Instant - 24 hours" },

  { platform: "Facebook", service: "Followers", quantity: 1000, costPrice: 1000, sellingPrice: 1800, deliveryTime: "1-3 days" },
  { platform: "Facebook", service: "Page Likes", quantity: 1000, costPrice: 900, sellingPrice: 1700, deliveryTime: "1-3 days" },
  { platform: "Facebook", service: "Post Likes", quantity: 500, costPrice: 300, sellingPrice: 650, deliveryTime: "Instant - 24 hours" },

  { platform: "YouTube", service: "Subscribers", quantity: 100, costPrice: 700, sellingPrice: 1200, deliveryTime: "1-5 days" },
  { platform: "YouTube", service: "Views", quantity: 1000, costPrice: 200, sellingPrice: 500, deliveryTime: "1-2 days" },
  { platform: "YouTube", service: "Likes", quantity: 100, costPrice: 150, sellingPrice: 350, deliveryTime: "1-2 days" },

  { platform: "X", service: "Followers", quantity: 1000, costPrice: 800, sellingPrice: 1500, deliveryTime: "1-3 days" },
  { platform: "X", service: "Likes", quantity: 500, costPrice: 250, sellingPrice: 600, deliveryTime: "1-2 days" },
];

export default function BoostPage() {
  const db = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [saving, setSaving] = useState(false);
  const [smmsocServices, setSmmsocServices] = useState<any[]>([]);
  const [loadingSmmsoc, setLoadingSmmsoc] = useState(false);

  const [form, setForm] = useState({
    platform: "",
    service: "",
    quantity: "",
    costPrice: "",
    sellingPrice: "",
    deliveryTime: "",
    providerServiceId: "",
  });

  const userDocRef = useMemoFirebase(
    () => (db && user ? doc(db, "users", user.uid) : null),
    [db, user]
  );

  const { data: userData } = useDoc(userDocRef);

  const servicesQuery = useMemoFirebase(() => {
    if (!db) return null;

    return query(
      collection(db, "social_services"),
      orderBy("platform")
    );
  }, [db]);

  const { data: services, loading } = useCollection(servicesQuery);

  const isAdmin = userData?.role === "admin";

  const loadSmmsocServices = async () => {
    if (!user || !isAdmin) return;

    setLoadingSmmsoc(true);

    try {
      const idToken = await user.getIdToken();

      const response = await fetch("/api/boost/smmsoc-services", {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || result.status !== true) {
        throw new Error(
          result.message || "Unable to load SMMSOC services."
        );
      }

      setSmmsocServices(
        Array.isArray(result.services) ? result.services : []
      );

      toast({
        title: "SMMSOC Services Loaded",
        description: `${Array.isArray(result.services) ? result.services.length : 0} services loaded from SMMSOC.`,
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "SMMSOC Error",
        description:
          error?.message || "Unable to load SMMSOC services.",
      });
    } finally {
      setLoadingSmmsoc(false);
    }
  };

  const importSmmsocService = (service: any) => {
    const providerServiceId = String(service?.service ?? "").trim();
    const name = String(service?.name ?? "").trim();
    const category = String(service?.category ?? "").trim();
    const rate = Number(service?.rate);
    const min = Number(service?.min);
    const max = Number(service?.max);

    if (!providerServiceId || !name) {
      toast({
        variant: "destructive",
        title: "Invalid SMMSOC service",
        description: "The service is missing its ID or name.",
      });
      return;
    }

    if (
      !Number.isFinite(rate) ||
      !Number.isFinite(min) ||
      !Number.isFinite(max) ||
      min < 1 ||
      max < min
    ) {
      toast({
        variant: "destructive",
        title: "Invalid SMMSOC service",
        description: "The service has invalid rate or quantity limits.",
      });
      return;
    }

    const lower = `${name} ${category}`.toLowerCase();

    const platform = lower.includes("instagram")
      ? "Instagram"
      : lower.includes("tiktok") || lower.includes("tik tok")
      ? "TikTok"
      : lower.includes("facebook")
      ? "Facebook"
      : lower.includes("youtube")
      ? "YouTube"
      : lower.includes("twitter") || lower.includes(" x ")
      ? "X"
      : "";

    setForm({
      platform,
      service: name,
      quantity: String(min),
      costPrice: String(rate),
      sellingPrice: "",
      deliveryTime: "Provider delivery",
      providerServiceId,
    });

    toast({
      title: "SMMSOC Service Loaded",
      description: `Service ${providerServiceId} loaded into the form. Set your selling price before saving.`,
    });

    document.getElementById("add-custom-service")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  const addService = async (
    serviceData: {
      platform: string;
      service: string;
      quantity: number;
      costPrice: number;
      sellingPrice: number;
      deliveryTime: string;
      providerServiceId?: string;
    }
  ) => {
    if (!db || !isAdmin) return;

    await addDoc(collection(db, "social_services"), {
      category: "boost",
      platform: serviceData.platform,
      service: serviceData.service,
      quantity: Number(serviceData.quantity),
      costPrice: Number(serviceData.costPrice),
      sellingPrice: Number(serviceData.sellingPrice),
      deliveryTime: serviceData.deliveryTime,
      ...(serviceData.providerServiceId
        ? { providerServiceId: String(serviceData.providerServiceId).trim() }
        : {}),
      active: true,
      createdAt: serverTimestamp(),
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!db || !isAdmin) return;

    if (
      !form.platform ||
      !form.service ||
      !form.quantity ||
      !form.sellingPrice
    ) {
      toast({
        variant: "destructive",
        title: "Missing information",
        description: "Please complete the required fields.",
      });
      return;
    }

    setSaving(true);

    try {
      await addService({
        platform: form.platform,
        service: form.service,
        quantity: Number(form.quantity),
        costPrice: Number(form.costPrice || 0),
        sellingPrice: Number(form.sellingPrice),
        deliveryTime: form.deliveryTime || "Pending",
        providerServiceId: form.providerServiceId,
      });

      toast({
        title: "Service Added 🚀",
        description: "BOOST service created successfully.",
      });

      setForm({
        platform: "",
        service: "",
        quantity: "",
        costPrice: "",
        sellingPrice: "",
        deliveryTime: "",
        providerServiceId: "",
      });
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Unable to add service.",
      });
    }

    setSaving(false);
  };

  const addPopularCatalog = async () => {
    if (!db || !isAdmin) return;

    const confirmed = window.confirm(
      `Add ${popularServices.length} popular BOOST services?`
    );

    if (!confirmed) return;

    setSaving(true);

    try {
      for (const service of popularServices) {
        await addService(service);
      }

      toast({
        title: "Catalog Added 🎉",
        description: `${popularServices.length} BOOST services were added.`,
      });
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Some services could not be added.",
      });
    }

    setSaving(false);
  };

  const removeService = async (serviceId: string) => {
    if (!db || !isAdmin) return;

    const confirmed = window.confirm(
      "Are you sure you want to delete this service?"
    );

    if (!confirmed) return;

    try {
      await deleteDoc(doc(db, "social_services", serviceId));

      toast({
        title: "Service Deleted",
        description: "The service has been removed.",
      });
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Unable to delete service.",
      });
    }
  };

  if (!isAdmin) {
    return (
      <div className="p-6">
        Admin access required.
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6">

      <div>
        <h1 className="text-3xl font-black">
          BOOST Management 🚀
        </h1>

        <p className="text-muted-foreground">
          Manage your social media growth services
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Quick Service Catalog ⚡</CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Quickly add Instagram, TikTok, Facebook, YouTube and X service templates.
            You can adjust pricing later.
          </p>

          <Button
            onClick={addPopularCatalog}
            disabled={saving}
            className="w-full md:w-auto"
          >
            {saving
              ? "Adding Services..."
              : `Add ${popularServices.length} Popular Services 🚀`}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>SMMSOC Services</CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Load the live SMMSOC catalog and import a service into the form.
          </p>

          <Button
            type="button"
            onClick={loadSmmsocServices}
            disabled={loadingSmmsoc}
          >
            {loadingSmmsoc ? "Loading SMMSOC..." : "Load SMMSOC Services"}
          </Button>

          {smmsocServices.length > 0 && (
            <div className="space-y-2 max-h-[500px] overflow-y-auto">
              {smmsocServices.map((service: any, index: number) => (
                <div
                  key={`${service?.service ?? "service"}-${index}`}
                  className="border rounded-lg p-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
                >
                  <div>
                    <p className="font-bold">
                      {service?.service} — {service?.name}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {service?.category || "SMMSOC"} • Rate: {service?.rate} • Min: {service?.min} • Max: {service?.max}
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    onClick={() => importSmmsocService(service)}
                  >
                    Import
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card id="add-custom-service">
        <CardHeader>
          <CardTitle>Add Custom Service</CardTitle>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="grid md:grid-cols-2 gap-4">

            <div>
              <Label>Platform *</Label>
              <Input
                placeholder="Instagram"
                value={form.platform}
                onChange={(e) =>
                  setForm({ ...form, platform: e.target.value })
                }
              />
            </div>

            <div>
              <Label>Service *</Label>
              <Input
                placeholder="Followers"
                value={form.service}
                onChange={(e) =>
                  setForm({ ...form, service: e.target.value })
                }
              />
            </div>

            <div>
              <Label>Quantity *</Label>
              <Input
                type="number"
                placeholder="1000"
                value={form.quantity}
                onChange={(e) =>
                  setForm({ ...form, quantity: e.target.value })
                }
              />
            </div>

            <div>
              <Label>Delivery Time</Label>
              <Input
                placeholder="1-3 days"
                value={form.deliveryTime}
                onChange={(e) =>
                  setForm({ ...form, deliveryTime: e.target.value })
                }
              />
            </div>

            <div>
              <Label>Provider Service ID</Label>
              <Input
                type="text"
                placeholder="Example: 59"
                value={form.providerServiceId}
                onChange={(e) =>
                  setForm({ ...form, providerServiceId: e.target.value })
                }
              />
              <p className="text-xs text-muted-foreground mt-1">
                Enter the service ID from SMMSOC.
              </p>
            </div>

            <div>
              <Label>Cost Price</Label>
              <Input
                type="number"
                placeholder="800"
                value={form.costPrice}
                onChange={(e) =>
                  setForm({ ...form, costPrice: e.target.value })
                }
              />
            </div>

            <div>
              <Label>Selling Price *</Label>
              <Input
                type="number"
                placeholder="1500"
                value={form.sellingPrice}
                onChange={(e) =>
                  setForm({ ...form, sellingPrice: e.target.value })
                }
              />
            </div>

            <div className="md:col-span-2">
              <Button disabled={saving} className="w-full">
                {saving ? "Saving..." : "Add Service 🚀"}
              </Button>
            </div>

          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            Existing Services ({services?.length || 0})
          </CardTitle>
        </CardHeader>

        <CardContent>

          {loading && (
            <p className="text-muted-foreground">
              Loading services...
            </p>
          )}

          <div className="space-y-3">

            {services?.map((service: any) => (
              <div
                key={service.id}
                className="border rounded-lg p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
              >
                <div>
                  <p className="font-bold">
                    {service.platform} — {service.service}
                  </p>

                  <p className="text-sm text-muted-foreground">
                    {service.quantity} • ₦
                    {Number(
                      service.sellingPrice ??
                      service.sellingprice ??
                      0
                    ).toLocaleString()} •{" "}
                    {service.deliveryTime ??
                      service.deliverytime ??
                      "Pending"}
                  </p>
                </div>

                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => removeService(service.id)}
                >
                  Delete
                </Button>
              </div>
            ))}

            {!loading && (!services || services.length === 0) && (
              <p className="text-muted-foreground">
                No BOOST services yet.
              </p>
            )}

          </div>
        </CardContent>
      </Card>

    </div>
  );
}
