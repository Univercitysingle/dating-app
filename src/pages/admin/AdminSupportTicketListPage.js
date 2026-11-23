import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '../../api/apiClient';

const statusStyle = (status) => {
  const value = String(status || '').toLowerCase();
  if (value === 'open') return 'bg-emerald-50 text-emerald-700 ring-emerald-600/15';
  if (value === 'in progress') return 'bg-amber-50 text-amber-700 ring-amber-600/15';
  if (value === 'waiting for customer') return 'bg-sky-50 text-sky-700 ring-sky-600/15';
  if (value === 'closed') return 'bg-slate-100 text-slate-600 ring-slate-500/15';
  return 'bg-indigo-50 text-indigo-700 ring-indigo-600/15';
};

const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
    : 'Not available';
};

const slaState = (ticket) => {
  if (!ticket.slaDueAt) return 'Not set';
  const due = new Date(ticket.slaDueAt);
  if (Number.isNaN(due.getTime())) return 'Not set';
  if (ticket.status !== 'Closed' && due.getTime() < Date.now()) return 'Overdue';
  return formatDate(ticket.slaDueAt);
};

const AdminSupportTicketListPage = () => {
  const [tickets, setTickets] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [category, setCategory] = useState('');
  const [sla, setSla] = useState('');
  const [assignment, setAssignment] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const requestSequence = useRef(0);

  const fetchTickets = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '10' });
      if (status) params.set('status', status);
      if (priority) params.set('priority', priority);
      if (category) params.set('category', category);
      if (sla) params.set('sla', sla);
      if (assignment) params.set('assignment', assignment);
      if (search) params.set('search', search);
      const response = await apiClient.get('/admin/support-tickets?' + params.toString());
      if (requestId !== requestSequence.current) return;
      const nextTotalPages = Math.max(1, Number(response?.totalPages) || 1);
      setTotal(Number(response?.total) || 0);
      setTotalPages(nextTotalPages);
      if (page > nextTotalPages) {
        setPage(nextTotalPages);
        return;
      }
      setTickets(Array.isArray(response?.tickets) ? response.tickets : []);
    } catch (err) {
      if (requestId !== requestSequence.current) return;
      setError(err.data?.message || err.message || 'An error occurred while fetching tickets.');
    } finally {
      if (requestId === requestSequence.current) setIsLoading(false);
    }
  }, [page, status, priority, category, sla, assignment, search]);

  useEffect(() => { fetchTickets(); }, [fetchTickets]);

  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const handleStatusChange = (value) => {
    setPage(1);
    setStatus(value);
  };

  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setStatus('');
    setPriority('');
    setCategory('');
    setSla('');
    setAssignment('');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <header className="support-inbox-header flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-indigo-600">Customer care</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">Support inbox</h1>
          <p className="mt-1 text-sm text-slate-500">Manage requests, assign ownership and respond to customers.</p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <div className="rounded-xl bg-slate-50 px-4 py-2.5">
            <span className="block text-lg font-bold leading-5 tabular-nums text-slate-900">{total}</span>
            <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Total tickets</span>
          </div>
          <button type="button" onClick={fetchTickets} disabled={isLoading} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-700 disabled:opacity-50" aria-label="Refresh support tickets">
            <span className={isLoading ? 'animate-spin' : ''} aria-hidden="true">↻</span>{isLoading ? 'Refreshing' : 'Refresh'}
          </button>
        </div>
      </header>

      <section className="support-inbox-filters rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Support ticket filters">
        <form onSubmit={handleSearch} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-[minmax(260px,1.5fr)_repeat(5,minmax(135px,1fr))_auto_auto]">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">Search tickets</span>
            <input type="search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Ticket number, subject or customer" aria-label="Search tickets by number, subject or customer" maxLength={100} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">Status</span>
            <select value={status} onChange={(event) => handleStatusChange(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100">
              <option value="">All statuses</option>
              <option value="Open">Open</option>
              <option value="In Progress">In progress</option>
              <option value="Waiting for Customer">Waiting for customer</option>
              <option value="Closed">Closed</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">Priority</span>
            <select value={priority} onChange={event => { setPage(1); setPriority(event.target.value); }} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">
              <option value="">All priorities</option><option>Urgent</option><option>High</option><option>Normal</option><option>Low</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">Category</span>
            <select value={category} onChange={event => { setPage(1); setCategory(event.target.value); }} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">
              <option value="">All categories</option><option>Account</option><option>Payments</option><option>Profile</option><option>Verification</option><option>Safety</option><option>Technical</option><option>Other</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">Assignment</span>
            <select value={assignment} onChange={event => { setPage(1); setAssignment(event.target.value); }} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">
              <option value="">All tickets</option><option value="assigned">Assigned</option><option value="unassigned">Unassigned</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">SLA</span>
            <select value={sla} onChange={event => { setPage(1); setSla(event.target.value); }} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">
              <option value="">All SLA states</option><option value="overdue">Overdue</option><option value="due-soon">Due within 24 hours</option>
            </select>
          </label>
          <div className="flex items-end">
            <button type="submit" className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 md:w-auto">Search</button>
          </div>
          <div className="flex items-end">
            <button type="button" onClick={clearFilters} disabled={!search && !searchInput && !status && !priority && !category && !sla && !assignment} className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 md:w-auto">Clear</button>
          </div>
        </form>
      </section>

      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"><span>{error}</span><button type="button" onClick={fetchTickets} className="font-semibold underline">Try again</button></div>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="Support ticket results">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
          <div><h3 className="font-bold text-slate-900">Support requests</h3><p className="mt-1 text-xs text-slate-500">Sorted by most recently updated</p></div>
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700" role="status" aria-live="polite">{isLoading && tickets.length > 0 ? 'Updating results…' : `Page ${page} of ${totalPages}`}</span>
        </div>
        <div className="grid grid-cols-1 gap-3 p-3 md:hidden">
          {isLoading && tickets.length === 0 ? (
            <div className="rounded-xl border border-slate-100 p-8 text-center text-sm text-slate-500"><span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600 align-middle" /> <span className="ml-2">Loading support inbox…</span></div>
          ) : error && tickets.length === 0 ? (
            <div className="rounded-xl border border-slate-100 p-6 text-center text-sm text-slate-500">The queue could not be loaded. Use the retry action above.</div>
          ) : tickets.length === 0 ? (
            <div className="rounded-xl border border-slate-100 p-8 text-center"><p className="font-semibold text-slate-800">No matching tickets</p><p className="mt-1 text-sm text-slate-500">Try another search or clear the filters.</p></div>
          ) : tickets.map((ticket) => (
            <article key={ticket._id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-500">{ticket.ticketNumber ? `#${ticket.ticketNumber}` : 'Ticket number pending'}</span>
                <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusStyle(ticket.status)}`}>{ticket.status || 'Unknown'}</span>
              </div>
              <h4 className="mt-3 break-words text-sm font-semibold text-slate-900">{ticket.subject || 'No subject'}</h4>
              <p className="mt-1 truncate text-sm text-slate-600">{ticket.userId?.name || 'Unknown user'}</p>
              <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-100 pt-3 text-xs">
                <div><span className="block text-slate-400">Priority</span><span className="mt-0.5 inline-block font-semibold text-slate-700">{ticket.priority || 'Normal'}</span></div>
                <div><span className="block text-slate-400">Category</span><span className="mt-0.5 inline-block font-medium text-slate-700">{ticket.category || 'Other'}</span></div>
                <div className="min-w-0"><span className="block text-slate-400">Assigned to</span><span className="mt-0.5 block truncate font-medium text-slate-700">{ticket.assignedToUid ? (ticket.assignedToName || 'Administrator') : 'Unassigned'}</span></div>
                <div><span className="block text-slate-400">SLA</span><span className={`mt-0.5 block font-semibold ${slaState(ticket) === 'Overdue' ? 'text-rose-700' : 'text-slate-600'}`}>{slaState(ticket)}</span></div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-xs text-slate-400">Updated {formatDate(ticket.updatedAt)}</span>
                <Link to={`/admin/support-tickets/${ticket._id}`} className="shrink-0 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700">Open ticket</Link>
              </div>
            </article>
          ))}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="support-inbox-table min-w-full">
            <thead><tr><th scope="col">Ticket</th><th scope="col">Customer</th><th scope="col">Subject</th><th scope="col">Status</th><th scope="col">Priority</th><th scope="col">Category</th><th scope="col">Assignment</th><th scope="col">SLA</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {isLoading && tickets.length === 0 ? (
                <tr><td colSpan="10" className="py-12 text-center"><span className="inline-flex items-center gap-3 text-sm text-slate-500"><span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />Loading support inbox…</span></td></tr>
              ) : error && tickets.length === 0 ? (
                <tr><td colSpan="10" className="py-10 text-center text-sm text-slate-500">The queue could not be loaded. Use the retry action above.</td></tr>
              ) : tickets.length === 0 ? (
                <tr><td colSpan="10" className="px-5 py-14 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-xl text-emerald-600">✓</div><p className="mt-3 font-semibold text-slate-800">No matching tickets</p><p className="mt-1 text-sm text-slate-500">Try another search or clear the filters.</p></td></tr>
              ) : tickets.map((ticket) => (
                <tr key={ticket._id}>
                  <td><span className="font-semibold text-slate-800">{ticket.ticketNumber ? `#${ticket.ticketNumber}` : 'Ticket number pending'}</span></td>
                  <td className="support-customer-cell"><span className="block font-medium text-slate-800">{ticket.userId?.name || 'Unknown user'}</span>{ticket.userId?.email && <span className="support-customer-email mt-0.5 block text-xs text-slate-400" title={ticket.userId.email}>{ticket.userId.email}</span>}</td>
                  <td><span className="block truncate font-medium text-slate-700" title={ticket.subject}>{ticket.subject || 'No subject'}</span><span className="mt-1 block whitespace-nowrap text-[11px] text-slate-400">Updated {formatDate(ticket.updatedAt)}</span></td>
                  <td><span className={`support-ticket-status inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusStyle(ticket.status)}`}>{ticket.status || 'Unknown'}</span></td>
                  <td><span className={`support-ticket-priority inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${ticket.priority === 'Urgent' ? 'bg-rose-100 text-rose-800' : ticket.priority === 'High' ? 'bg-orange-100 text-orange-800' : 'bg-slate-100 text-slate-600'}`}>{ticket.priority || 'Normal'}</span></td>
                  <td><span className="text-xs text-slate-600">{ticket.category || 'Other'}</span></td>
                  <td><span className="text-xs text-slate-600">{ticket.assignedToUid ? (ticket.assignedToName || 'Administrator') : 'Unassigned'}</span></td>
                  <td><span className={`whitespace-nowrap text-xs font-semibold ${slaState(ticket) === 'Overdue' ? 'text-rose-700' : 'text-slate-500'}`}>{slaState(ticket)}</span></td>
                  <td className="text-right"><Link to={`/admin/support-tickets/${ticket._id}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-indigo-700 hover:border-indigo-200 hover:bg-indigo-50">Open <span aria-hidden="true">→</span></Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-3 border-t border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">Showing {tickets.length ? (page - 1) * 10 + 1 : 0} to {(page - 1) * 10 + tickets.length} of {total} tickets</p>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Previous page of support tickets" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={isLoading || page <= 1} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40">Previous</button>
            <button type="button" aria-label="Next page of support tickets" onClick={() => setPage((value) => Math.min(totalPages, value + 1))} disabled={isLoading || page >= totalPages} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40">Next</button>
          </div>
        </div>
      </section>
    </div>
  );
};

export default AdminSupportTicketListPage;
