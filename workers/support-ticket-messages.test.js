import test from "node:test";
import assert from "node:assert/strict";
import { MongoDBConnection } from "./mongodb-connection.js";

const ticketId = "0123456789abcdef01234567";
const messageId = "abcdef0123456789abcdef01";

test("customer ticket reads exclude private staff notes and their attachments", async () => {
  const { ObjectId } = await import("mongodb");
  const ticketObjectId = new ObjectId(ticketId);
  const customerObjectId = new ObjectId("abcdef0123456789abcdef04");
  const staffObjectId = new ObjectId("abcdef0123456789abcdef03");
  const observedMessageQuery = [];
  const publicMessage = { _id: new ObjectId(messageId), message: "Customer-visible reply", senderId: staffObjectId };
  const internalNote = {
    _id: "abcdef0123456789abcdef02",
    message: "Private investigation note",
    isInternalNote: true,
    attachments: [{ key: "support-private", url: "private-url" }]
  };
  const updates = [];
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => ({
    collection(name) {
      if (name === "users") return {
        async findOne(query) { assert.deepEqual(query, { uid: "customer" }); return { _id: customerObjectId }; },
        find(query) {
          assert.deepEqual(query, { _id: { $in: [staffObjectId] } });
          return { async toArray() { return [{ _id: staffObjectId, name: "Support" }]; } };
        }
      };
      if (name === "supporttickets") return {
        async findOne(query) { assert.deepEqual(query, { _id: ticketObjectId, userId: customerObjectId }); return { _id: ticketObjectId, userId: customerObjectId, ticketNumber: "1001" }; }
      };
      if (name === "ticketmessages") return {
        find(query) {
          observedMessageQuery.push(query);
          return {
            sort() { return this; },
            async toArray() { return [publicMessage]; }
          };
        }
      };
      assert.fail("Unexpected collection: " + name);
    }
  });

  const result = await connection.getSupportTicket("customer", ticketId);

  assert.equal(result.status, 200);
  assert.deepEqual(observedMessageQuery[0], {
    ticketId: ticketObjectId,
    isInternalNote: { $ne: true }
  });
  assert.equal(result.body.messages.length, 1);
  assert.equal(result.body.messages[0].message, "Customer-visible reply");
  assert.equal(String(result.body.messages[0].senderId._id), String(publicMessage.senderId));
  assert.equal(result.body.messages.some(message => message._id === internalNote._id), false);
  assert.equal(JSON.stringify(result.body).includes("Private investigation note"), false);
});

test("customers cannot edit or delete staff replies or private internal notes", async () => {
  const { ObjectId } = await import("mongodb");
  const customerObjectId = new ObjectId("abcdef0123456789abcdef04");
  const ticketObjectId = new ObjectId(ticketId);
  const messageQueries = [];
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => ({
    collection(name) {
      if (name === "users") return {
        async findOne(query) { assert.deepEqual(query, { uid: "customer" }); return { _id: customerObjectId }; }
      };
      if (name === "supporttickets") return {
        async findOne(query) { assert.deepEqual(query, { _id: ticketObjectId, userId: customerObjectId }); return { _id: ticketObjectId, userId: customerObjectId }; }
      };
      if (name === "ticketmessages") return {
        async findOne(query) {
          messageQueries.push(query);
          return null;
        },
        async updateOne() { assert.fail("Unauthorized customer mutation must not run"); }
      };
      assert.fail("Unexpected collection: " + name);
    }
  });

  const edited = await connection.updateSupportTicketMessage("customer", ticketId, messageId, {
    message: "Attempted change"
  });
  const deleted = await connection.deleteSupportTicketMessage("customer", ticketId, messageId);

  assert.equal(edited.status, 404);
  assert.equal(deleted.status, 404);
  assert.equal(messageQueries.length, 2);
  for (const query of messageQueries) {
    assert.equal(query.senderId, customerObjectId);
    assert.equal(query._id instanceof ObjectId, true);
    assert.equal(String(query.ticketId), String(ticketObjectId));
    assert.deepEqual(query.isFromAdmin, { $ne: true });
    assert.deepEqual(query.isInternalNote, { $ne: true });
  }
});


test("customers cannot edit old messages but can still delete their own messages", async () => {
  const { ObjectId } = await import("mongodb");
  const customerObjectId = new ObjectId("abcdef0123456789abcdef04");
  const ticketObjectId = new ObjectId(ticketId);
  const oldMessage = {
    _id: new ObjectId(messageId),
    ticketId: ticketObjectId,
    senderId: customerObjectId,
    message: "Too old to change",
    createdAt: new Date(Date.now() - 2 * 60 * 1000)
  };
  const updates = [];
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => ({
    collection(name) {
      if (name === "users") return {
        async findOne(query) { assert.deepEqual(query, { uid: "customer" }); return { _id: customerObjectId }; }
      };
      if (name === "supporttickets") return {
        async findOne(query) { assert.deepEqual(query, { _id: ticketObjectId, userId: customerObjectId }); return { _id: ticketObjectId, userId: customerObjectId }; },
        async updateOne() { return { matchedCount: 1 }; }
      };
      if (name === "ticketmessages") return {
        async findOne(query) { return { ...oldMessage }; },
        async updateOne(...args) { updates.push(args); return { matchedCount: 1 }; }
      };
      if (name === "auditlogs") return {
        async insertOne() { return { insertedId: "audit-delete" }; },
        async deleteOne() { return { deletedCount: 1 }; }
      };
      assert.fail("Unexpected collection: " + name);
    }
  });

  const edited = await connection.updateSupportTicketMessage("customer", ticketId, messageId, { message: "Changed" });
  const deleted = await connection.deleteSupportTicketMessage("customer", ticketId, messageId);

  assert.equal(edited.status, 403);
  assert.equal(deleted.status, 200);
  assert.equal(updates.length, 1);
  assert.equal(updates[0][1].$set.message, "This message was deleted.");
});

test("admins can edit and soft-delete private staff notes with audit history", async () => {
  const { ObjectId } = await import("mongodb");
  const ticketObjectId = new ObjectId(ticketId);
  const messageObjectId = new ObjectId(messageId);
  const staffObjectId = new ObjectId("abcdef0123456789abcdef03");
  const observedQueries = [];
  const auditEvents = [];
  const updates = [];
  const makeConnection = () => {
    const connection = new MongoDBConnection({}, {});
    connection.requireAdmin = async () => ({ status: 200, body: { authorized: true } });
    connection.getClient = async () => ({});
    connection.getDatabase = () => ({
      collection(name) {
        if (name === "users") return {
          async findOne(query) {
            assert.deepEqual(query, { uid: "admin-user" });
            return { _id: staffObjectId };
          }
        };
        if (name === "supporttickets") return {
          async findOne(query) {
            assert.deepEqual(query, { _id: ticketObjectId });
            return { _id: ticketObjectId };
          },
          async updateOne(...args) { updates.push(args); return { matchedCount: 1 }; }
        };
        if (name === "ticketmessages") return {
          async findOne(query) {
            observedQueries.push(query);
            return {
              _id: messageObjectId,
              ticketId: ticketObjectId,
              senderId: staffObjectId,
              message: "Private staff note",
              isInternalNote: true,
              isFromAdmin: true,
              attachments: [{ key: "private-file" }],
              createdAt: new Date(),
              updatedAt: new Date("2026-11-23T10:00:00.000Z")
            };
          },
          async updateOne(...args) { updates.push(args); return { matchedCount: 1 }; }
        };
        if (name === "auditlogs") return {
          async insertOne(event) {
            auditEvents.push(event);
            return { insertedId: "audit-" + auditEvents.length };
          },
          async deleteOne() { return { deletedCount: 1 }; }
        };
        assert.fail("Unexpected collection: " + name);
      }
    });
    return connection;
  };

  const editResult = await makeConnection().updateSupportTicketMessage(
    "admin-user", ticketId, messageId, { message: "Corrected private note" }, true
  );
  assert.equal(editResult.status, 200);
  assert.equal(editResult.body.message, "Corrected private note");
  assert.equal(observedQueries[0].isInternalNote, undefined);
  assert.equal(observedQueries[0].isFromAdmin, undefined);
  assert.equal(auditEvents[0].eventType, "support_ticket_message_edited");
  assert.equal(auditEvents[0].actorType, "admin");

  const deleteResult = await makeConnection().deleteSupportTicketMessage(
    "admin-user", ticketId, messageId, true
  );
  assert.equal(deleteResult.status, 200);
  assert.equal(observedQueries[1].isInternalNote, undefined);
  assert.equal(observedQueries[1].isFromAdmin, undefined);
  assert.equal(auditEvents[1].eventType, "support_ticket_message_deleted");
  assert.deepEqual(auditEvents[1].attachments, [{ key: "private-file" }]);
  const deleteMutation = updates.find(([filter, update]) =>
    update?.$unset?.attachments === ""
  );
  assert.ok(deleteMutation);
  assert.equal(deleteMutation[1].$set.message, "This message was deleted.");
});


test("support ticket numbers are sequential, padded numeric references", async () => {
  let sequence = 0;
  const db = {
    collection(name) {
      assert.equal(name, "counters");
      return {
        async findOneAndUpdate(filter, update, options) {
          assert.deepEqual(filter, { _id: "support-ticket-number" });
          assert.deepEqual(update, { $inc: { sequence: 1 } });
          assert.equal(options.upsert, true);
          assert.equal(options.returnDocument, "after");
          sequence += 1;
          return { _id: "support-ticket-number", sequence };
        }
      };
    }
  };
  const { allocateSupportTicketNumber } = await import("./mongodb-connection.js");
  assert.deepEqual([
    await allocateSupportTicketNumber(db),
    await allocateSupportTicketNumber(db),
    await allocateSupportTicketNumber(db)
  ], ["1001", "1002", "1003"]);
});


test("concurrent customer reads converge on one numeric reference for a legacy ticket", async () => {
  const { ObjectId } = await import("mongodb");
  const customerId = new ObjectId("abcdef0123456789abcdef04");
  const ticketObjectId = new ObjectId("abcdef0123456789abcdef05");
  let storedTicketNumber = "legacy-uuid-reference";
  let sequence = 0;
  const supportTickets = {
    async findOne(query) {
      if (query.userId) return { _id: ticketObjectId, userId: customerId, ticketNumber: storedTicketNumber, status: "Open" };
      return { ticketNumber: storedTicketNumber };
    },
    async updateOne(query, update) {
      assert.equal(query.ticketNumber, "legacy-uuid-reference");
      if (storedTicketNumber !== "legacy-uuid-reference") return { matchedCount: 0 };
      storedTicketNumber = update.$set.ticketNumber;
      return { matchedCount: 1 };
    }
  };
  const db = {
    collection(name) {
      if (name === "users") return { findOne: async query => query.uid ? { _id: customerId } : null };
      if (name === "supporttickets") return supportTickets;
      if (name === "counters") return {
        findOneAndUpdate: async () => ({ _id: "support-ticket-number", sequence: ++sequence })
      };
      if (name === "ticketmessages") return {
        find: () => ({ sort() { return this; }, toArray: async () => [] })
      };
      assert.fail("Unexpected collection: " + name);
    }
  };
  const connection = Object.create(MongoDBConnection.prototype);
  connection.getClient = async () => ({});
  connection.getDatabase = () => db;

  const [first, second] = await Promise.all([
    connection.getSupportTicket("customer-uid", ticketObjectId.toHexString()),
    connection.getSupportTicket("customer-uid", ticketObjectId.toHexString())
  ]);

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(first.body.ticket.ticketNumber, storedTicketNumber);
  assert.equal(second.body.ticket.ticketNumber, storedTicketNumber);
  assert.ok(Number.isSafeInteger(Number(storedTicketNumber)) && Number(storedTicketNumber) >= 1001);
  assert.equal(sequence, 2);
});
