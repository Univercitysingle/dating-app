import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import apiClient from '../api/apiClient';
import SupportPage from './SupportPage';

jest.mock('../api/apiClient', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() }
}));

describe('SupportPage ticket creation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    apiClient.get.mockResolvedValue([]);
  });

  test('does not invite duplicate ticket creation when an attachment upload fails', async () => {
    apiClient.post.mockImplementation((path) => {
      if (path === '/support-tickets') return Promise.resolve({ _id: 'ticket-123' });
      if (path === '/support-attachments') return Promise.reject(new Error('Upload failed'));
      return Promise.reject(new Error('Unexpected request'));
    });

    render(<MemoryRouter><SupportPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /create new ticket/i }));
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Payment question' } });
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Please check my payment.' } });

    const file = new File(['receipt'], 'receipt.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText(/Attachments/i), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: /submit ticket/i }));

    expect(await screen.findByRole('status')).toHaveTextContent(/ticket was created, but its attachments could not all be uploaded/i);
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledTimes(2));
    expect(apiClient.post).toHaveBeenCalledWith('/support-tickets', {
      subject: 'Payment question',
      message: 'Please check my payment.'
    });
    expect(screen.queryByRole('button', { name: /submit ticket/i })).not.toBeInTheDocument();
  });
});
