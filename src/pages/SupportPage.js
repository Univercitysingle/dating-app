import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '../api/apiClient';
import LoadingState from '../components/LoadingState';
import { getUserFriendlyError } from '../utils/apiErrors';

const SupportPage = () => {
  const [tickets, setTickets] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [attachmentError, setAttachmentError] = useState('');

  useEffect(() => {
    fetchTickets();
  }, []);

  const fetchTickets = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await apiClient.get('/support-tickets');
      const nextTickets = Array.isArray(response) ? response : Array.isArray(response?.tickets) ? response.tickets : [];
      setTickets(nextTickets);
    } catch (err) {
      setError(getUserFriendlyError(err, 'We could not load your support tickets. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleAttachmentChange = (event) => {
    const selected = Array.from(event.target.files || []);
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'];
    if (selected.length > 5) {
      setAttachmentError('You can attach up to 5 files per ticket.');
      setAttachments([]);
      event.target.value = '';
      return;
    }
    const invalid = selected.find(file => !allowedTypes.includes(file.type) || file.size < 1 || file.size > 10 * 1024 * 1024);
    if (invalid) {
      setAttachmentError('Choose JPEG, PNG, GIF, WebP or PDF files no larger than 10 MB each.');
      setAttachments([]);
      event.target.value = '';
      return;
    }
    setAttachmentError('');
    setAttachments(selected);
  };

  const handleCreateTicket = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      const ticket = await apiClient.post('/support-tickets', { subject, message });
      if (attachments.length) {
        const uploaded = [];
        for (const file of attachments) {
          const form = new FormData();
          form.append('ticketId', ticket._id);
          form.append('file', file);
          const result = await apiClient.post('/support-attachments', form);
          uploaded.push(result.attachment);
        }
        await apiClient.post('/support-tickets/' + ticket._id + '/messages', {
          message: 'Attachments added to this ticket.',
          attachments: uploaded
        });
      }
      setShowCreateForm(false);
      setSubject('');
      setMessage('');
      setAttachments([]);
      setAttachmentError('');
      await fetchTickets();
    } catch (err) {
      setError(getUserFriendlyError(err, 'We could not submit your support request. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-8 py-8">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-semibold">Support Tickets</h1>
        <button
          onClick={() => setShowCreateForm(!showCreateForm)}
          className="px-4 py-2 bg-primary text-white rounded-md hover:bg-primary-dark"
        >
          {showCreateForm ? 'Cancel' : 'Create New Ticket'}
        </button>
      </div>

      {showCreateForm && (
        <div className="bg-white p-6 rounded-lg shadow-md mb-8">
          <form onSubmit={handleCreateTicket}>
            <div className="mb-4">
              <label htmlFor="subject" className="block text-sm font-medium text-gray-700">Subject</label>
              <input
                type="text"
                id="subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="mt-1 block w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary sm:text-sm"
                required
              />
            </div>
            <div className="mb-4">
              <label htmlFor="message" className="block text-sm font-medium text-gray-700">Message</label>
              <textarea
                id="message"
                rows="4"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="mt-1 block w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-primary focus:border-primary sm:text-sm"
                required
              ></textarea>
            </div>
            <div className="mb-4">
              <label htmlFor="support-attachments" className="block text-sm font-medium text-gray-700">Attachments (images or PDF, up to 5 files, 10 MB each)</label>
              <input id="support-attachments" type="file" multiple accept="image/jpeg,image/png,image/gif,image/webp,application/pdf"
                onChange={handleAttachmentChange}
                className="mt-1 block w-full text-sm" />
              {attachmentError && <p className="mt-2 text-sm text-red-600" role="alert">{attachmentError}</p>}
              {attachments.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-2"><p className="text-sm text-gray-500">{attachments.map(file => file.name).join(', ')}</p><button type="button" onClick={() => { setAttachments([]); setAttachmentError(''); const input = document.getElementById('support-attachments'); if (input) input.value = ''; }} className="text-sm font-medium text-primary underline">Remove files</button></div>}
            </div>
            {error && <p className="text-red-500 text-sm mb-4">{error}</p>}
            <button
              type="submit"
              className="px-4 py-2 bg-primary text-white rounded-md hover:bg-primary-dark"
              disabled={isLoading || !subject.trim() || !message.trim() || Boolean(attachmentError)}
            >
              {isLoading ? 'Submitting...' : 'Submit Ticket'}
            </button>
          </form>
        </div>
      )}

      {isLoading && <LoadingState compact title="Updating your support requests" message="Loading your tickets or submitting your request." slowMessage="The support service is responding slowly. Please keep this page open while we wait." />}
      {!isLoading && !error && tickets.length === 0 && <p>You have no support tickets.</p>}

      {error && !showCreateForm && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert"><p>{error}</p><button type="button" onClick={fetchTickets} className="mt-2 font-semibold underline">Try again</button></div>}

      <div className="space-y-4">
        {tickets.map((ticket) => (
          <Link to={`/support/tickets/${ticket._id}`} key={ticket._id} className="block bg-white p-6 rounded-lg shadow-md hover:shadow-lg transition-shadow">
            <div className="flex justify-between">
              <h2 className="text-lg font-semibold text-primary-dark">{ticket.subject}</h2>
              <span className={`px-3 py-1 text-sm rounded-full ${
                ticket.status === 'Open' ? 'bg-green-200 text-green-800' :
                ticket.status === 'In Progress' ? 'bg-yellow-200 text-yellow-800' :
                'bg-gray-200 text-gray-800'
              }`}>
                {ticket.status}
              </span>
            </div>
            <p className="text-sm text-gray-600 mt-2">Ticket #{ticket.ticketNumber}</p>
            <p className="text-sm text-gray-500 mt-1">Last updated: {new Date(ticket.updatedAt).toLocaleString()}</p>
          </Link>
        ))}
      </div>
    </div>
  );
};

export default SupportPage;
