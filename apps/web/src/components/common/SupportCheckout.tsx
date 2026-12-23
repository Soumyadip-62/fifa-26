"use client";

import { useState } from "react";
import Script from "next/script";
import { Button } from "@/components/ui/button";
import {
  createPaymentOrder,
  verifyPayment,
  type CheckoutResponse,
} from "@/lib/api/payments";

type RazorpayCheckout = {
  open(): void;
  on(event: "payment.failed", callback: (event: { error?: { description?: string } }) => void): void;
};

declare global {
  interface Window {
    Razorpay?: new (options: {
      key: string;
      amount: number;
      currency: string;
      name: string;
      description: string;
      order_id: string;
      handler: (payment: CheckoutResponse) => void;
      modal: { ondismiss: () => void };
    }) => RazorpayCheckout;
  }
}

export function SupportCheckout() {
  const [scriptReady, setScriptReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("100");
  const [message, setMessage] = useState("");

  async function handleCheckout() {
    const rupees = Number(amount);
    const paise = Math.round(rupees * 100);
    if (!Number.isFinite(rupees) || rupees < 1 || rupees > 5000 || !Number.isSafeInteger(paise)) {
      setMessage("Enter an amount between ₹1 and ₹5,000.");
      return;
    }
    const key = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
    if (!key || !window.Razorpay) {
      setMessage("Checkout is unavailable. Please try again later.");
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      const order = await createPaymentOrder(paise);
      let completed = false;
      const checkout = new window.Razorpay({
        key,
        amount: order.amount,
        currency: order.currency,
        name: "NinetyPlus",
        description: "Support NinetyPlus",
        order_id: order.order_id,
        handler: async (payment) => {
          completed = true;
          if (payment.razorpay_order_id !== order.order_id) {
            setMessage("Payment could not be verified. Please contact support.");
            setBusy(false);
            return;
          }
          try {
            const result = await verifyPayment(payment, order.order_token);
            setMessage(
              result.success
                ? "Payment verified. Thank you for your support!"
                : "Payment could not be verified. Please contact support.",
            );
          } catch {
            setMessage("Payment could not be verified. Please contact support.");
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            if (!completed) {
              setMessage("Checkout cancelled.");
              setBusy(false);
            }
          },
        },
      });
      checkout.on("payment.failed", (event) => {
        setMessage(event.error?.description ?? "Payment failed. Please try again.");
      });
      checkout.open();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Checkout failed.");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
        onError={() => setMessage("Checkout could not load. Please refresh and try again.")}
      />
      <label className="text-xs text-muted-foreground" htmlFor="support-amount">
        Support NinetyPlus (₹)
      </label>
      <div className="flex items-center gap-2">
        <input
          id="support-amount"
          type="number"
          min="1"
          max="5000"
          step="0.01"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          className="h-9 w-20 rounded-md border border-border bg-card px-2 text-sm text-foreground"
        />
        <Button type="button" size="sm" onClick={handleCheckout} disabled={busy || !scriptReady}>
          {busy ? "Opening…" : "Pay now"}
        </Button>
      </div>
      {message && <p role="status" className="max-w-56 text-xs text-muted-foreground">{message}</p>}
    </div>
  );
}
