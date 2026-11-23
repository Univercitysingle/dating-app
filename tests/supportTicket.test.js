const request = require('supertest');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const User = require('../models/User');
const SupportTicket = require('../models/SupportTicket');
const TicketMessage = require('../models/TicketMessage');
const AuditLogForSupportTest = require('../models/AuditLog');
const supportTicketController = require('../controllers/supportTicketController');
const adminSupportTicketController = require('../controllers/adminSupportTicketController');
const adminAuthMiddleware = require('../middleware/adminAuthMiddleware');
const authMiddleware = require('../middleware/authentication');
const { v4: uuidv4 } = require('uuid');

let mongoServer;
const app = express();
app.use(express.json());

// Mock middlewares
jest.mock('../middleware/adminAuthMiddleware', () => (req, res, next) => {
    const mongoose = require('mongoose');
  req.user = { _id: new mongoose.Types.ObjectId(), role: 'admin' };
  next();
});
let mockUserId;

jest.mock('../middleware/authentication', () => (req, res, next) => {
  req.user = { _id: mockUserId, uid: 'test-uid' };
  next();
});

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const mongoUri = mongoServer.getUri();
  await mongoose.connect(mongoUri, { useNewUrlParser: true, useUnifiedTopology: true });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

describe('Support Ticket Flow', () => {
  jest.setTimeout(10000);
  let user;
  let admin;
  let ticket;

  // User routes
  app.post('/tickets', authMiddleware, supportTicketController.createTicket);
  app.get('/tickets', authMiddleware, supportTicketController.getTicketsForUser);
  app.get('/tickets/:ticketId', authMiddleware, supportTicketController.getTicketByIdForUser);
  app.post('/tickets/:ticketId/messages', authMiddleware, supportTicketController.addMessageToTicket);
  app.patch('/tickets/:ticketId/messages/:messageId', authMiddleware, supportTicketController.editOwnTicketMessage);
  app.delete('/tickets/:ticketId/messages/:messageId', authMiddleware, supportTicketController.deleteOwnTicketMessage);

  // Admin routes
  app.get('/admin/tickets', adminAuthMiddleware, adminSupportTicketController.getAllTickets);
  app.get('/admin/tickets/:ticketId', adminAuthMiddleware, adminSupportTicketController.getTicketByIdForAdmin);
  app.post('/admin/tickets/:ticketId/messages', adminAuthMiddleware, adminSupportTicketController.addAdminMessageToTicket);
  app.put('/admin/tickets/:ticketId/status', adminAuthMiddleware, adminSupportTicketController.updateTicketStatus);
  app.patch('/admin/tickets/:ticketId/messages/:messageId', adminAuthMiddleware, adminSupportTicketController.editTicketMessageAsAdmin);
  app.delete('/admin/tickets/:ticketId/messages/:messageId', adminAuthMiddleware, adminSupportTicketController.deleteTicketMessageAsAdmin);

  beforeEach(async () => {
    mockUserId = new mongoose.Types.ObjectId();
    user = new User({
      _id: mockUserId,
      uid: 'test-uid',
      email: 'test@example.com',
      name: 'Test User',
    });
    await user.save();

    admin = new User({
        _id: new mongoose.Types.ObjectId(),
        uid: 'admin-uid',
        email: 'admin@example.com',
        name: 'Admin User',
        role: 'admin',
    });
    await admin.save();

    ticket = new SupportTicket({
      userId: user._id,
      subject: 'Test Ticket',
      ticketNumber: uuidv4(),
    });
    await ticket.save();
  });

  afterEach(async () => {
    await User.deleteMany({});
    await SupportTicket.deleteMany({});
    await TicketMessage.deleteMany({});
  });

  it('rejects malformed ticket IDs before querying ticket ownership', async () => {
    const response = await request(app).get('/tickets/not-an-object-id');
    expect(response.status).toBe(400);
    expect(response.body.message).toBe('Invalid ticket ID.');
  });

  it('rejects malformed ticket IDs on admin detail and status routes', async () => {
    const detail = await request(app).get('/admin/tickets/not-an-object-id');
    const status = await request(app)
      .put('/admin/tickets/not-an-object-id/status')
      .send({ status: 'Closed' });

    expect(detail.status).toBe(400);
    expect(status.status).toBe(400);
    expect(detail.body.message).toBe('Invalid ticket ID.');
    expect(status.body.message).toBe('Invalid ticket ID.');
  });

  it('rejects invalid and oversized support messages', async () => {
    const empty = await request(app)
      .post(`/tickets/${ticket._id}/messages`)
      .send({ message: '   ' });
    const oversized = await request(app)
      .post(`/admin/tickets/${ticket._id}/messages`)
      .send({ message: 'x'.repeat(5001) });

    expect(empty.status).toBe(400);
    expect(oversized.status).toBe(400);
  });

  it('rejects invalid ticket creation fields', async () => {
    const response = await request(app)
      .post('/tickets')
      .send({ subject: { $ne: '' }, message: 'Initial message' });

    expect(response.status).toBe(400);
  });

  it('should create a new support ticket', async () => {
    const response = await request(app)
      .post('/tickets')
      .send({ subject: 'New Ticket', message: 'This is a test message.' });
    expect(response.status).toBe(201);
    expect(response.body.subject).toBe('New Ticket');
  });

  it('should get all tickets for a user', async () => {
    const response = await request(app).get('/tickets');
    expect(response.status).toBe(200);
    expect(response.body.length).toBe(1);
  });

  it('should add a message to a ticket', async () => {
    const response = await request(app)
      .post(`/tickets/${ticket._id}/messages`)
      .send({ message: 'Another message' });
    expect(response.status).toBe(201);
    expect(response.body.message).toBe('Another message');
  });

  it('should get all tickets for an admin', async () => {
    const response = await request(app).get('/admin/tickets');
    expect(response.status).toBe(200);
    expect(response.body.tickets.length).toBe(1);
  });

  it('rejects MongoDB operator objects in the admin ticket status filter', async () => {
    const response = await request(app)
      .get('/admin/tickets')
      .query({ status: { $ne: 'Closed' } });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe('Invalid ticket status.');
  });

  it('rejects MongoDB operator objects when an admin updates ticket status', async () => {
    const response = await request(app)
      .put(`/admin/tickets/${ticket._id}/status`)
      .send({ status: { $ne: 'Closed' } });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe('Invalid ticket status.');
    const unchangedTicket = await SupportTicket.findById(ticket._id);
    expect(unchangedTicket.status).toBe('Open');
  });

  it('should add an admin message to a ticket', async () => {
    const response = await request(app)
      .post(`/admin/tickets/${ticket._id}/messages`)
      .send({ message: 'Admin reply' });
    expect(response.status).toBe(201);
    expect(response.body.isFromAdmin).toBe(true);
  });


  it('allows customers to edit only their own recent ticket messages', async () => {
    const message = await TicketMessage.create({ ticketId: ticket._id, senderId: user._id, message: 'Original' });
    const response = await request(app).patch(`/tickets/${ticket._id}/messages/${message._id}`).send({ message: 'Updated' });
    expect(response.status).toBe(200);
    expect(response.body.message).toBe('Updated');
    expect(response.body.editedAt).toBeTruthy();
  });

  it('prevents customers from editing admin messages', async () => {
    const message = await TicketMessage.create({ ticketId: ticket._id, senderId: user._id, message: 'Staff reply', isFromAdmin: true });
    const response = await request(app).patch(`/tickets/${ticket._id}/messages/${message._id}`).send({ message: 'Tampered' });
    expect(response.status).toBe(403);
    expect((await TicketMessage.findById(message._id)).message).toBe('Staff reply');
  });

  it('soft deletes customer messages while retaining original text for restricted admin review', async () => {
    const message = await TicketMessage.create({ ticketId: ticket._id, senderId: user._id, message: 'Sensitive original text' });
    const response = await request(app).delete(`/tickets/${ticket._id}/messages/${message._id}`);
    expect(response.status).toBe(200);
    const stored = await TicketMessage.findById(message._id).select('+deletedMessage');
    expect(stored.message).toBe('This message was deleted.');
    expect(stored.deletedMessage).toBe('Sensitive original text');
    expect(stored.deletedAt).toBeTruthy();
  });

  it('allows customers to delete their own messages after the one-minute edit window', async () => {
    const message = await TicketMessage.create({ ticketId: ticket._id, senderId: user._id, message: 'Old message', createdAt: new Date(Date.now() - 2 * 60 * 1000) });
    const response = await request(app).delete(`/tickets/${ticket._id}/messages/${message._id}`);
    expect(response.status).toBe(200);
    const deleted = await TicketMessage.findById(message._id).select('+deletedMessage');
    expect(deleted.message).toBe('This message was deleted.');
    expect(deleted.deletedMessage).toBe('Old message');
  });

  it('prevents customers from editing messages after the one-minute window', async () => {
    const message = await TicketMessage.create({ ticketId: ticket._id, senderId: user._id, message: 'Old message', createdAt: new Date(Date.now() - 2 * 60 * 1000) });
    const response = await request(app).patch(`/tickets/${ticket._id}/messages/${message._id}`).send({ message: 'Too late' });
    expect(response.status).toBe(403);
  });


  it('hides internal staff notes from customer ticket history', async () => {
    await TicketMessage.create({ ticketId: ticket._id, senderId: admin._id, message: 'Private staff note', isFromAdmin: true, isInternalNote: true });
    const response = await request(app).get(`/tickets/${ticket._id}`);
    expect(response.status).toBe(200);
    expect(response.body.messages).toHaveLength(0);
  });

  it('allows admins to edit messages and records an audit entry', async () => {
    const message = await TicketMessage.create({ ticketId: ticket._id, senderId: user._id, message: 'Customer message' });
    const response = await request(app).patch(`/admin/tickets/${ticket._id}/messages/${message._id}`).send({ message: 'Admin corrected message' });
    expect(response.status).toBe(200);
    expect(response.body.message).toBe('Admin corrected message');
    const AuditLog = require('../models/AuditLog');
    expect(await AuditLog.countDocuments({ action: 'support_ticket_message_edited', targetId: message._id })).toBe(1);
  });

  it('allows admins to soft delete messages and records an audit entry', async () => {
    const message = await TicketMessage.create({ ticketId: ticket._id, senderId: user._id, message: 'Original admin-reviewed text' });
    const response = await request(app).delete(`/admin/tickets/${ticket._id}/messages/${message._id}`);
    expect(response.status).toBe(200);
    const stored = await TicketMessage.findById(message._id).select('+deletedMessage');
    expect(stored.deletedMessage).toBe('Original admin-reviewed text');
    const AuditLog = require('../models/AuditLog');
    expect(await AuditLog.countDocuments({ action: 'support_ticket_message_deleted', targetId: message._id })).toBe(1);
  });

  it('persists ticket priority, category, assignment and resolution metadata with audit history', async () => {
    const response = await request(app)
      .put(`/admin/tickets/${ticket._id}/status`)
      .send({
        status: 'Closed',
        priority: 'Urgent',
        category: 'Payments',
        assignedToUid: 'admin-uid',
        resolutionSummary: 'Gateway settlement was verified and the issue was resolved.',
      });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'Closed',
      priority: 'Urgent',
      category: 'Payments',
      assignedToUid: 'admin-uid',
      resolutionSummary: 'Gateway settlement was verified and the issue was resolved.',
    });
    expect(response.body.resolvedAt).toBeTruthy();
    const AuditLog = require('../models/AuditLog');
    expect(await AuditLog.countDocuments({ action: 'support_ticket_updated', targetId: ticket._id })).toBe(1);
  });

  it('rejects invalid ticket metadata and unknown update fields', async () => {
    const invalidPriority = await request(app)
      .put(`/admin/tickets/${ticket._id}/status`)
      .send({ priority: 'Critical' });
    const unknownField = await request(app)
      .put(`/admin/tickets/${ticket._id}/status`)
      .send({ isAdmin: true });
    expect(invalidPriority.status).toBe(400);
    expect(unknownField.status).toBe(400);
  });

  it('does not change ticket status when an administrator adds a private note', async () => {
    const response = await request(app)
      .post(`/admin/tickets/${ticket._id}/messages`)
      .send({ message: 'Internal investigation note', isInternalNote: true });
    expect(response.status).toBe(201);
    expect((await SupportTicket.findById(ticket._id)).status).toBe('Open');
  });

  it('returns staff, metadata and audit history for the admin detail view', async () => {
    await AuditLogForSupportTest.create({
      adminId: admin._id,
      action: 'support_ticket_updated',
      targetType: 'SupportTicket',
      targetId: ticket._id,
      changes: { priority: { from: 'Normal', to: 'High' } },
    });
    const response = await request(app).get(`/admin/tickets/${ticket._id}`);
    expect(response.status).toBe(200);
    expect(response.body.staff.some(person => person.uid === 'admin-uid')).toBe(true);
    expect(response.body.history.some(entry => entry.eventType === 'support_ticket_updated')).toBe(true);
  });

  it('should update a ticket status', async () => {
    const response = await request(app)
      .put(`/admin/tickets/${ticket._id}/status`)
      .send({ status: 'Closed', resolutionSummary: 'Issue resolved after investigation.' });
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('Closed');
  });
});
