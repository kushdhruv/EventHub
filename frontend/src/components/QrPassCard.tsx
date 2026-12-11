import { Check, Copy, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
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
      width: 112,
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
    <div className="flex flex-col gap-3 rounded-lg border border-stone-200 bg-stone-50/70 p-3.5 sm:flex-row sm:items-center">
      <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-md border border-stone-200 bg-white p-1.5">
        {svgMarkup ? (
          <div
            aria-label={`QR code for ${ticket.uniqueTicketCode}`}
            className="h-full w-full [&>svg]:h-full [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
          />
        ) : (
          <QrCode className="h-10 w-10 text-stone-400" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-stone-950">
            #{ticket.ticketNumber} · {ticket.uniqueTicketCode}
          </span>
          <span
            className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${TICKET_STATUS_STYLE[ticket.ticketStatus]}`}
          >
            {ticket.ticketStatus}
          </span>
        </div>

        <p className="mt-2 break-all rounded border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-stone-600">
          QR Token: {ticket.qrPayloadToken}
        </p>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-stone-500">
            Issued {new Date(ticket.issuedAt).toLocaleString()}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-[#0E5A47]" /> Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" /> Copy token
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
