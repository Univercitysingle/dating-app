import test from "node:test";
import assert from "node:assert/strict";
import { MongoDBConnection } from "./mongodb-connection.js";

const ticketId = "0123456789abcdef01234567";
const messageId = "abcdef0123456789abcdef01";

test("customer ticket reads exclude private staff notes and their attachments", async () => {
  const { ObjectId } = await import("mongodb");
  const ticketObjectId = new ObjectId(ticketId);
  const observedMessageQuery = [];
  const publicMessage = { _id: messageId, message: "Customer-visible reply", senderId: "abcdef0123456789abcdef03" };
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
        async findOne() { return { _id: "customer-id" }; },
        find() {
          return { async toArray() { return [{ _id: "abcdef0123456789abcdef03", name: "Support" }]; } };
        }
      };
      if (name === "supporttickets") return {
        async findOne() { return { _id: ticketObjectId, userId: "customer-id" }; }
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
  assert.equal(result.body.messages.some(message => message._id === internalNote._id), false);
  assert.equal(JSON.stringify(result.body).includes("Private investigation note"), false);
});

test("customers cannot edit or delete staff replies or private internal notes", async () => {
  const messageQueries = [];
  const connection = new MongoDBConnection({}, {});
  connection.getClient = async () => ({});
  connection.getDatabase = () => ({
    collection(name) {
      if (name === "users") return {
        async findOne() { return { _id: "customer-id" }; }
      };
      if (name === "supporttickets") return {
        async findOne() { return { _id: ticketId, userId: "customer-id" }; }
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
    assert.equal(query.senderId, "customer-id");
    assert.deepEqual(query.isFromAdmin, { $ne: true });
    assert.deepEqual(query.isInternalNote, { $ne: true });
  }
});
