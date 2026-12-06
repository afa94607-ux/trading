import React, { useEffect, useState } from 'react';
import { MessageSquare, X, Send, HelpCircle, ShieldAlert, Plus } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import { useApp } from '../hooks/useAppContext.tsx';
import type { SupportTicket } from '../types/index.ts';

const FAQS = [
  {
    q: 'Are practice balances real money or withdrawable?',
    a: 'No. All balances on Aurex Exchange are virtual paper-trading credits designed for simulation and education. Real deposits and withdrawals are disabled until licensed custody providers are integrated.',
  },
  {
    q: 'How are fixed-duration practice contracts settled?',
    a: 'Opening timestamps, expiration timestamps, and opening/closing prices are enforced strictly by the backend server using independently sourced market data feeds. Neither users nor administrators can alter settlement outcomes.',
  },
  {
    q: 'What happens if market data is unavailable at expiration?',
    a: 'If a reliable external market quote cannot be retrieved at contract settlement, the position is automatically marked unresolved and your reserved practice credits are returned in full.',
  },
  {
    q: 'How can I top up or reset my practice credits?',
    a: 'Open the Account Dashboard or Practice Credits panel to add virtual USDT credits or reset your paper balance to 100,000.00 USDT.',
  },
];

export function SupportWidget() {
  const { supportOpen, setSupportOpen, isAuthenticated, notify } = useApp();
  const [tab, setTab] = useState<'tickets' | 'new' | 'faq'>('faq');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<'general' | 'trading' | 'account' | 'security' | 'bug'>('general');
  const [message, setMessage] = useState('');
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadTickets = async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiRequest<{ tickets: SupportTicket[] }>('/api/support/tickets');
      setTickets(res.tickets);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (supportOpen && isAuthenticated) {
      loadTickets();
    }
  }, [supportOpen, isAuthenticated]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      notify('Please sign in to submit a support ticket.', 'info');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ticket: SupportTicket }>('/api/support/tickets', {
        method: 'POST',
        body: { subject, category, message },
      });
      setTickets((prev) => [res.ticket, ...prev]);
      setSelectedTicket(res.ticket);
      setSubject('');
      setMessage('');
      setTab('tickets');
      notify('Support ticket submitted.', 'success');
    } catch (err: any) {
      notify(err?.message || 'Unable to submit ticket.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ticket: SupportTicket }>(
        `/api/support/tickets/${selectedTicket.id}/reply`,
        { method: 'POST', body: { message: replyText } }
      );
      setSelectedTicket(res.ticket);
      setTickets((prev) => prev.map((t) => (t.id === res.ticket.id ? res.ticket : t)));
      setReplyText('');
    } catch (err: any) {
      notify(err?.message || 'Unable to send reply.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {/* Floating Yellow Support Button matching reference screenshots */}
      <button
        type="button"
        onClick={() => setSupportOpen(true)}
        aria-label="Open customer support"
        className="fixed right-4 bottom-20 lg:bottom-6 z-40 w-13 h-13 rounded-full bg-[#FFD500] hover:bg-[#f0c800] text-[#080808] shadow-lg shadow-black/15 flex items-center justify-center transition-transform active:scale-95"
      >
        <MessageSquare className="w-6 h-6" />
      </button>

      {supportOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="bg-white dark:bg-[#14181F] w-full sm:max-w-lg sm:rounded-3xl rounded-t-3xl max-h-[85vh] flex flex-col border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 bg-[#FFD500] text-[#080808]">
              <div>
                <h3 className="font-display font-bold text-base">Aurex Support Desk</h3>
                <p className="text-xs opacity-80">support@aurex-exchange.example · 24/7 Ticket Desk</p>
              </div>
              <button
                type="button"
                onClick={() => setSupportOpen(false)}
                aria-label="Close support"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/10 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Security notice */}
            <div className="px-5 py-2.5 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200/60 dark:border-amber-900/40 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Security reminder: Support will never request your password, 2FA code, wallet recovery phrase, or private keys.
              </span>
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-1 p-2 border-b border-neutral-100 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => {
                  setTab('faq');
                  setSelectedTicket(null);
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                  tab === 'faq'
                    ? 'bg-[#080808] text-white dark:bg-[#FFD500] dark:text-[#080808]'
                    : 'text-[#8C929B] hover:text-[#080808] dark:hover:text-white'
                }`}
              >
                FAQ
              </button>
              <button
                type="button"
                onClick={() => setTab('tickets')}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                  tab === 'tickets'
                    ? 'bg-[#080808] text-white dark:bg-[#FFD500] dark:text-[#080808]'
                    : 'text-[#8C929B] hover:text-[#080808] dark:hover:text-white'
                }`}
              >
                My Tickets ({tickets.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('new');
                  setSelectedTicket(null);
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1 ${
                  tab === 'new'
                    ? 'bg-[#080808] text-white dark:bg-[#FFD500] dark:text-[#080808]'
                    : 'text-[#8C929B] hover:text-[#080808] dark:hover:text-white'
                }`}
              >
                <Plus className="w-3.5 h-3.5" /> New Ticket
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {tab === 'faq' && (
                <div className="space-y-3">
                  {FAQS.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-4 border border-neutral-200/50 dark:border-neutral-800"
                    >
                      <div className="flex items-start gap-2 font-semibold text-sm text-[#080808] dark:text-white">
                        <HelpCircle className="w-4 h-4 text-[#FFD500] shrink-0 mt-0.5" />
                        <span>{item.q}</span>
                      </div>
                      <p className="text-xs text-[#8C929B] mt-1.5 leading-relaxed">{item.a}</p>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'tickets' && !selectedTicket && (
                <div className="space-y-2.5">
                  {!isAuthenticated ? (
                    <p className="text-sm text-[#8C929B] text-center py-8">
                      Sign in to view your support tickets and message history.
                    </p>
                  ) : tickets.length === 0 ? (
                    <div className="text-center py-8">
                      <p className="text-sm text-[#8C929B]">No support tickets yet.</p>
                      <button
                        type="button"
                        onClick={() => setTab('new')}
                        className="mt-3 px-4 py-2 rounded-lg bg-[#FFD500] text-[#080808] text-xs font-semibold"
                      >
                        Create Support Ticket
                      </button>
                    </div>
                  ) : (
                    tickets.map((tk) => (
                      <button
                        key={tk.id}
                        type="button"
                        onClick={() => setSelectedTicket(tk)}
                        className="w-full text-left rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] p-3.5 border border-neutral-200/60 dark:border-neutral-800 hover:border-[#FFD500] transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-[#080808] dark:text-white truncate">
                            {tk.subject}
                          </span>
                          <span className="text-xs font-medium text-[#26B784] capitalize shrink-0">
                            {tk.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-[#8C929B] mt-1">
                          <span className="font-num">{tk.ticketCode}</span>
                          <span>·</span>
                          <span className="capitalize">{tk.category}</span>
                          <span>·</span>
                          <span>{new Date(tk.updatedAt).toLocaleDateString()}</span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}

              {tab === 'tickets' && selectedTicket && (
                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedTicket(null)}
                    className="text-xs font-semibold text-[#8C929B] hover:text-[#080808] dark:hover:text-white self-start"
                  >
                    ← Back to all tickets
                  </button>
                  <div className="text-sm font-bold text-[#080808] dark:text-white">
                    {selectedTicket.subject}{' '}
                    <span className="font-num text-xs font-normal text-[#8C929B]">
                      ({selectedTicket.ticketCode})
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {selectedTicket.messages.map((m, i) => (
                      <div
                        key={i}
                        className={`rounded-2xl p-3 text-xs leading-relaxed ${
                          m.sender === 'user'
                            ? 'bg-[#FFD500]/20 text-[#080808] dark:text-white ml-6'
                            : 'bg-[#F5F6F8] dark:bg-[#0B0E11] text-[#080808] dark:text-neutral-200 mr-6'
                        }`}
                      >
                        <div className="font-semibold mb-1 capitalize">
                          {m.sender === 'user' ? 'You' : 'Aurex Support'}
                        </div>
                        <p>{m.text}</p>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleReply} className="flex items-center gap-2 pt-2">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a reply..."
                      className="flex-1 rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] px-3.5 py-2.5 text-sm border border-neutral-200 dark:border-neutral-800 focus:outline-none focus:border-[#FFD500]"
                    />
                    <button
                      type="submit"
                      disabled={submitting || !replyText.trim()}
                      className="px-4 py-2.5 rounded-xl bg-[#FFD500] text-[#080808] font-semibold text-sm disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </div>
              )}

              {tab === 'new' && (
                <form onSubmit={handleCreateTicket} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#8C929B] mb-1">Category</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as any)}
                      className="w-full rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] px-3.5 py-2.5 text-sm border border-neutral-200 dark:border-neutral-800"
                    >
                      <option value="general">General Inquiry</option>
                      <option value="trading">Practice Trading & Contracts</option>
                      <option value="account">Account & Verification</option>
                      <option value="security">Security & 2FA</option>
                      <option value="bug">Report Technical Issue</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#8C929B] mb-1">Subject</label>
                    <input
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Briefly describe your question"
                      className="w-full rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] px-3.5 py-2.5 text-sm border border-neutral-200 dark:border-neutral-800 focus:outline-none focus:border-[#FFD500]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#8C929B] mb-1">Message</label>
                    <textarea
                      required
                      rows={4}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Provide details (never include passwords or private keys)..."
                      className="w-full rounded-xl bg-[#F5F6F8] dark:bg-[#0B0E11] px-3.5 py-2.5 text-sm border border-neutral-200 dark:border-neutral-800 focus:outline-none focus:border-[#FFD500]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 rounded-xl bg-[#FFD500] hover:bg-[#f0c800] text-[#080808] font-display font-bold text-sm transition-colors disabled:opacity-50"
                  >
                    {submitting ? 'Submitting...' : 'Submit Ticket'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
