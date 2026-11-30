/* ═══════════════════════════════════════════════════════════════════════
   Guest checkout: tickets without an account.

   Reached from an event page by anyone not signed in (and by everyone who
   opens a shared /e/<id> link). Name, email and phone are all it asks for:
   - a paid ticket goes straight to Paystack, which brings the buyer back to
     /t/<order>?k=… where the tickets appear;
   - a free ticket asks for a 6-digit code sent to the email first, so nobody
     can claim a whole event with made-up addresses.
   The tickets are emailed with their QR codes, and show in the app later if
   the buyer signs up with the same email.
   ═══════════════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Minus, Plus, Ticket } from 'lucide-react'
import { apiErrorMessage, warmUp } from '../lib/api'
import { money } from '../lib/format'
import { applySeo } from '../lib/seo'
import { getEvent, guestPurchase, requestGuestCode } from '../data/events'
import { orderCeiling, type BlorbEvent, type TicketType } from '../models/events'
import { Button } from '../ui/Button'
import { Card, EmptyState, Skeleton, SummaryRow } from '../ui/kit'
import { AppBar, ScreenBody, StickyFooter, showToast } from '../ui/Screen'
import { Field } from '../components/AddressSheet'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const PHONE_RE = /^(?:0|\+?234)[789][01]\d{8}$/

export default function GuestCheckoutScreen() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const wanted = (location.state as { ticketTypeId?: string } | null)?.ticketTypeId

  const [event, setEvent] = useState<BlorbEvent | null | undefined>(undefined)
  const [tier, setTier] = useState<TicketType | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [codeSentTo, setCodeSentTo] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    applySeo({ title: 'Get tickets | Blorbmart', noindex: true })
    warmUp()
    getEvent(id)
      .then((e) => {
        setEvent(e)
        const buyable = e.ticketTypes.filter((t) => !t.soldOut)
        setTier(buyable.find((t) => t.id === wanted) ?? buyable[0] ?? null)
      })
      .catch(() => setEvent(null))
  }, [id, wanted])

  if (event === undefined) {
    return (
      <>
        <AppBar title="Get tickets" />
        <ScreenBody padded>
          <Skeleton height={90} radius="var(--radius-md)" />
          <Skeleton height={56} style={{ marginTop: 16 }} />
          <Skeleton height={56} style={{ marginTop: 12 }} />
        </ScreenBody>
      </>
    )
  }

  if (event === null || !tier) {
    return (
      <>
        <AppBar title="Get tickets" />
        <EmptyState
          title={event === null ? 'Event not found' : 'No tickets left'}
          message={event === null ? 'It may have been removed.' : 'Every ticket for this event has gone.'}
          icon={<Ticket size={30} aria-hidden />}
          actionLabel="Back"
          onAction={() => navigate(-1)}
        />
      </>
    )
  }

  const free = tier.price <= 0
  const max = Math.max(1, orderCeiling(tier))
  const total = tier.price * quantity
  const cleanEmail = email.trim().toLowerCase()
  const detailsOk =
    name.trim().length >= 2 && EMAIL_RE.test(cleanEmail) && PHONE_RE.test(phone.replace(/[\s-]/g, ''))
  const codeSent = codeSentTo !== "" && codeSentTo === cleanEmail
  const needsCode = free && !codeSent

  const sendCode = async () => {
    setBusy(true)
    try {
      await requestGuestCode(event.id, cleanEmail)
      setCodeSentTo(cleanEmail)
      setCode('')
      showToast(`We sent a code to ${cleanEmail}`)
    } catch (e) {
      showToast(apiErrorMessage(e, 'We could not send the code.'))
    } finally {
      setBusy(false)
    }
  }

  const buy = async () => {
    setBusy(true)
    try {
      const order = await guestPurchase(event.id, {
        ticketTypeId: tier.id,
        quantity,
        name: name.trim(),
        email: cleanEmail,
        phone: phone.replace(/[\s-]/g, ''),
        code: free ? code.trim() : undefined,
      })
      if (order.authorizationUrl) {
        window.location.assign(order.authorizationUrl)
        return
      }
      navigate(`/t/${order.id}?k=${order.key}`, { replace: true })
    } catch (e) {
      showToast(apiErrorMessage(e, 'We could not get your tickets.'))
      setBusy(false)
    }
  }

  return (
    <>
      <AppBar title={event.title} subtitle={tier.name} />

      <ScreenBody bottomGap="var(--gap-xxl)" padded>
        <p className="t-body-sm" style={{ margin: 'var(--gap-md) 0 0' }}>
          No account needed. Your tickets come by email.{' '}
          <Link to="/login" state={{ from: `/events/${event.id}` }} style={{ color: 'var(--color-events)', fontWeight: 700 }}>
            Sign in instead
          </Link>
        </p>

        {/* ── Ticket and quantity ────────────────────────────────────── */}
        <div className="t-overline" style={{ margin: 'var(--gap-xl) 0 var(--gap-sm)' }}>
          Ticket
        </div>
        {event.ticketTypes.filter((t) => !t.soldOut).length > 1 && (
          <div style={{ display: 'flex', gap: 'var(--gap-sm)', flexWrap: 'wrap', marginBottom: 'var(--gap-sm)' }}>
            {event.ticketTypes
              .filter((t) => !t.soldOut)
              .map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="press"
                  onClick={() => {
                    setTier(t)
                    setQuantity(1)
                  }}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 'var(--radius-pill)',
                    border: `1px solid ${t.id === tier.id ? 'var(--color-events)' : 'var(--color-line)'}`,
                    background: t.id === tier.id ? 'var(--color-events-soft)' : 'var(--color-surface)',
                    fontWeight: 700,
                  }}
                >
                  {t.name} · {t.price > 0 ? money(t.price) : 'Free'}
                </button>
              ))}
          </div>
        )}
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--gap-md)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="t-h4 clamp-1">{tier.name}</div>
              <div className="t-caption">
                {free ? 'Free entry' : money(tier.price)} each · up to {max} per order
              </div>
            </div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 'var(--gap-sm)',
                padding: 4,
                borderRadius: 'var(--radius-pill)',
                background: 'var(--color-events-soft)',
              }}
            >
              <button type="button" className="press" aria-label="One fewer ticket" disabled={quantity <= 1} onClick={() => setQuantity((q) => Math.max(1, q - 1))} style={stepStyle(quantity <= 1)}>
                <Minus size={16} aria-hidden />
              </button>
              <span className="t-h4" style={{ minWidth: 22, textAlign: 'center' }}>{quantity}</span>
              <button type="button" className="press" aria-label="One more ticket" disabled={quantity >= max} onClick={() => setQuantity((q) => Math.min(max, q + 1))} style={stepStyle(quantity >= max)}>
                <Plus size={16} aria-hidden />
              </button>
            </div>
          </div>
        </Card>

        {/* ── Buyer ──────────────────────────────────────────────────── */}
        <div className="t-overline" style={{ margin: 'var(--gap-xl) 0 var(--gap-sm)' }}>
          Your details
        </div>
        <Field label="Full name" value={name} onChange={setName} placeholder="As it should appear on the ticket" />
        <Field label="Email (your tickets are sent here)" value={email} onChange={setEmail} inputMode="email" type="email" placeholder="you@example.com" />
        <Field label="Phone" value={phone} onChange={setPhone} inputMode="tel" placeholder="08012345678" />

        {free && codeSent && (
          <>
            <Field label={`Code we emailed to ${codeSentTo}`} value={code} onChange={setCode} inputMode="numeric" placeholder="6 digits" />
            <button type="button" className="t-caption" onClick={sendCode} disabled={busy} style={{ color: 'var(--color-events)', fontWeight: 700, background: 'none', padding: 0 }}>
              Send a new code
            </button>
          </>
        )}

        {!free && (
          <Card style={{ marginTop: 'var(--gap-lg)' }}>
            <SummaryRow label={`${quantity} × ${tier.name}`} value={money(total)} />
            <p className="t-caption" style={{ margin: 'var(--gap-sm) 0 0' }}>
              You pay with Paystack: card, bank transfer or USSD.
            </p>
          </Card>
        )}
      </ScreenBody>

      <StickyFooter>
        {needsCode ? (
          <Button label="Email me a code" glow disabled={!detailsOk || busy} busy={busy} onClick={sendCode} />
        ) : (
          <Button
            label={free ? `Get ${quantity === 1 ? 'my ticket' : `${quantity} tickets`}` : `Pay ${money(total)}`}
            glow
            disabled={!detailsOk || busy || (free && code.trim().length !== 6)}
            busy={busy}
            onClick={buy}
          />
        )}
      </StickyFooter>
    </>
  )
}

function stepStyle(disabled: boolean): React.CSSProperties {
  return {
    display: 'grid',
    placeItems: 'center',
    width: 32,
    height: 32,
    borderRadius: '50%',
    background: 'var(--color-surface)',
    color: disabled ? 'var(--color-ink-disabled)' : 'var(--color-events)',
    opacity: disabled ? 0.6 : 1,
  }
}
