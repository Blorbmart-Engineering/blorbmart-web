/* ═══════════════════════════════════════════════════════════════════════
   A guest's tickets: /t/<order>?k=<key>.

   Opened from the ticket email, and where Paystack returns a guest buyer.
   The key is an HMAC of the order id, so the link is the ticket: no sign-in.
   While a fresh payment is still settling, the page checks again every few
   seconds; the backend asks Paystack itself, so nothing here can mark an
   order paid.
   ═══════════════════════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { Download, Ticket as TicketIcon } from 'lucide-react'
import { apiErrorMessage } from '../lib/api'
import { dayAndTime } from '../lib/format'
import { applySeo } from '../lib/seo'
import { guestOrder, type GuestOrder } from '../data/events'
import type { EventTicket } from '../models/events'
import { Button } from '../ui/Button'
import { EmptyState, Skeleton } from '../ui/kit'
import { FadeSlideIn } from '../ui/motion'
import { AppBar, ScreenBody } from '../ui/Screen'
import { TicketStub } from './TicketsScreen'

const POLL_MS = 4000
const POLL_FOR_MS = 2 * 60 * 1000

export default function GuestTicketsScreen() {
  const { orderId = '' } = useParams()
  const [params] = useSearchParams()
  const key = params.get('k') || ''
  const navigate = useNavigate()

  const [order, setOrder] = useState<GuestOrder | null | undefined>(undefined)
  const [error, setError] = useState('')
  const started = useRef(Date.now())

  useEffect(() => {
    applySeo({ title: 'Your tickets | Blorbmart', noindex: true })
  }, [])

  useEffect(() => {
    let cancelled = false
    let timer: number | undefined
    const load = async () => {
      try {
        const next = await guestOrder(orderId, key)
        if (cancelled) return
        setOrder(next)
        const settling = next.status !== 'issued' && next.status !== 'failed'
        if (settling && Date.now() - started.current < POLL_FOR_MS) {
          timer = window.setTimeout(load, POLL_MS)
        }
      } catch (e) {
        if (cancelled) return
        setError(apiErrorMessage(e, 'We could not open these tickets.'))
        setOrder(null)
      }
    }
    void load()
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
    }
  }, [orderId, key])

  if (order === undefined) {
    return (
      <>
        <AppBar title="Your tickets" />
        <ScreenBody padded>
          <Skeleton height={520} radius="var(--radius-xl)" />
        </ScreenBody>
      </>
    )
  }

  if (order === null) {
    return (
      <>
        <AppBar title="Tickets" />
        <EmptyState
          title="We could not open these tickets"
          message={error || 'Use the link in your ticket email.'}
          icon={<TicketIcon size={30} aria-hidden />}
          actionLabel="Browse events"
          onAction={() => navigate('/events')}
        />
      </>
    )
  }

  if (order.status === 'failed') {
    return (
      <>
        <AppBar title={order.eventTitle || 'Tickets'} />
        <EmptyState
          title="This order did not go through"
          message={order.failureReason || 'No money was taken for tickets that were not issued.'}
          icon={<TicketIcon size={30} aria-hidden />}
          actionLabel="Try again"
          onAction={() => navigate(`/events/${order.eventId}`)}
        />
      </>
    )
  }

  if (order.status !== 'issued') {
    return (
      <>
        <AppBar title={order.eventTitle || 'Tickets'} />
        <EmptyState
          title="Confirming your payment…"
          message="This takes a few seconds. Your tickets will appear here and in your email. If you closed Paystack before paying, go back and try again."
          icon={<TicketIcon size={30} aria-hidden />}
          actionLabel="Back to the event"
          onAction={() => navigate(`/events/${order.eventId}`)}
        />
      </>
    )
  }

  const when = order.event?.startsAt ? dayAndTime(new Date(order.event.startsAt)) : ''
  const where = [order.event?.venueName, order.event?.venueAddress].filter(Boolean).join(', ')

  return (
    <>
      <AppBar title={order.eventTitle} subtitle={`${order.tickets.length} × ${order.ticketTypeName}`} />
      <ScreenBody bottomGap="120px" padded>
        <p className="t-body-sm" style={{ margin: 'var(--gap-md) 0 var(--gap-lg)' }}>
          {order.holderName ? `${order.holderName}, you're in. ` : "You're in. "}
          {when && `${when}. `}
          {where && `${where}. `}
          Show each QR code at the door; one code lets one person in. A copy is in {order.guestEmail || 'your email'}.
        </p>
        {order.tickets.map((ticket, i) => (
          <FadeSlideIn key={ticket.id} delay={i * 60}>
            <div style={{ marginBottom: 'var(--gap-xl)' }}>
              <GuestTicket ticket={ticket} />
            </div>
          </FadeSlideIn>
        ))}
        <div style={{ maxWidth: 380, margin: '0 auto' }}>
          <Button label="Save as PDF" icon={<Download size={17} aria-hidden />} onClick={() => window.print()} />
        </div>
      </ScreenBody>
    </>
  )
}

function GuestTicket({ ticket }: { ticket: EventTicket }) {
  const [qr, setQr] = useState<string | null>(null)
  useEffect(() => {
    QRCode.toDataURL(ticket.qr, { width: 640, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0B1220', light: '#FFFFFF' } })
      .then(setQr)
      .catch(() => setQr(null))
  }, [ticket.qr])
  return <TicketStub ticket={ticket} qr={qr} />
}
