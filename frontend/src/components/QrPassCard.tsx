import { Check, Copy, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { formatFriendlyDate } from '../lib/event-media';
import type { TicketDto } from '../lib/types';

interface QrPassCardProps {
  ticket: TicketDto;
}

const TICKET_STATUS_STYLE: Record<TicketDto['ticketStatus'], string> = {
  ISSUED: 'bg-[#ECF5F2] text-[#0E5A47] border-[#0E5A47]/20',
  USED: 'bg-stone-100 text-stone-700 border-stone-300',
  CANCELLED: 'bg-red-50 text-red-700 border-red-200',
};

export function QrPassCard({ ticket }: QrPassCardProps) {
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toString(ticket.qrPayloadToken, {
      type: 'svg',
      margin: 1,
      width: 120,
      color: { dark: '#141413', light: '#FFFFFF' },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {
        if (active) setSvgMarkup('');
      });

    return () => {
      active = false;
    };
  }, [ticket.qrPayloadToken]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(ticket.qrPayloadToken);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-stone-200 bg-stone-50/70 p-4 sm:flex-row sm:items-center">
      <div className="flex h-32 w-32 shrink-0 items-center justify-center self-center rounded-xl border border-stone-200 bg-white p-2 sm:self-auto">
        {svgMarkup ? (
          <div
            aria-label={`QR code for ${ticket.uniqueTicketCode}`}
            className="h-full w-full [&>svg]:h-full [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
          />
        ) : (
          <QrCode className="h-12 w-12 text-stone-400" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-sm font-bold text-stone-950">
            #{ticket.ticketNumber} · {ticket.uniqueTicketCode}
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${TICKET_STATUS_STYLE[ticket.ticketStatus]}`}
          >
            {ticket.ticketStatus}
          </span>
        </div>

        <p className="mt-1.5 text-sm text-stone-700">
          {ticket.ticketStatus === 'ISSUED'
            ? 'Show this QR code at the venue gate for quick check-in.'
            : ticket.ticketStatus === 'USED'
              ? 'This ticket has already been scanned at the gate.'
              : 'This ticket is no longer active.'}
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/80 pt-2.5">
          <span className="text-xs text-stone-500">
            Issued {formatFriendlyDate(ticket.issuedAt)}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#0E5A47]" /> Pass copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> Copy pass code
              </>
            )}
          </button>
        </div>

        <details className="mt-2">
          <summary className="cursor-pointer text-[11px] font-medium text-stone-500 hover:text-stone-700">
            View gate token string
          </summary>
          <p className="mt-1 break-all rounded border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-stone-600">
            {ticket.qrPayloadToken}
          </p>
        </details>
      </div>
    </div>
  );
}
