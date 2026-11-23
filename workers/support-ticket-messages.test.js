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
        async findOne(query) { assert.deepEqual(query, { _id: ticketObjectId, userId: customerObjectId }); return { _id: ticketObjectId, userId: customerObjectId }; }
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
    assert.equal(query.ticketId, ticketObjectId);
    assert.deepEqual(query.isFromAdmin, { $ne: true });
    assert.deepEqual(query.isInternalNote, { $ne: true });
  }
});
