import {
  PAYMENT_STATUS_LABELS,
  type PaymentStatus,
  RAFFLE_STATUS_LABELS,
  type RaffleStatus,
  RESERVATION_STATUS_LABELS,
  type ReservationStatus,
  TICKET_STATUS_LABELS,
  type TicketStatus,
} from "@/shared/domain/state-machines";

type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "border-brand-border bg-brand-cream text-brand-ink",
  success: "border-[#27471f]/25 bg-[#e4efda] text-[#27471f]",
  warning: "border-[#684600]/25 bg-[#fcf0cc] text-[#684600]",
  danger: "border-[#8c1d18]/25 bg-[#fbe4e2] text-[#8c1d18]",
  info: "border-[#1c4466]/25 bg-[#e6eef5] text-[#1c4466]",
};

function BadgePill({ label, tone }: { label: string; tone: BadgeTone }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  );
}

export function RaffleStatusBadge({ status }: { status: RaffleStatus }) {
  const toneMap: Record<RaffleStatus, BadgeTone> = {
    DRAFT: "neutral",
    PUBLISHED: "success",
    PAUSED: "warning",
    FINISHED: "info",
    ARCHIVED: "neutral",
  };
  return <BadgePill label={RAFFLE_STATUS_LABELS[status]} tone={toneMap[status]} />;
}

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  const toneMap: Record<TicketStatus, BadgeTone> = {
    AVAILABLE: "success",
    RESERVED: "warning",
    PAID: "info",
  };
  return <BadgePill label={TICKET_STATUS_LABELS[status]} tone={toneMap[status]} />;
}

export function ReservationStatusBadge({ status }: { status: ReservationStatus }) {
  const toneMap: Record<ReservationStatus, BadgeTone> = {
    PENDING: "warning",
    CONFIRMED: "success",
    EXPIRED: "neutral",
    CANCELLED: "danger",
  };
  return <BadgePill label={RESERVATION_STATUS_LABELS[status]} tone={toneMap[status]} />;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const toneMap: Record<PaymentStatus, BadgeTone> = {
    PENDING: "warning",
    CONFIRMED: "success",
    REJECTED: "danger",
  };
  return <BadgePill label={PAYMENT_STATUS_LABELS[status]} tone={toneMap[status]} />;
}
