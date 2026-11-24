const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const httpMocks = require('node-mocks-http');
const {
  updateCurrentUserProfile,
  uploadPhoto,
  updatePhotoOrder,
  deletePhoto,
  getUserProfile,
} = require('../controllers/usersController');
const User = require('../models/User');
const { deleteFile, uploadFile } = require('../services/s3Service');
const sharp = require('sharp');

jest.mock('../services/s3Service', () => ({
    deleteFile: jest.fn(),
    uploadFile: jest.fn(),
}));

jest.mock('../services/socket', () => ({
    getIO: jest.fn(() => ({
        to: jest.fn().mockReturnThis(),
        emit: jest.fn(),
    })),
}));

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const mongoUri = mongoServer.getUri();
  await mongoose.connect(mongoUri, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

describe('Users Controller', () => {
  let user;

  beforeEach(async () => {
    jest.clearAllMocks();
    await User.deleteMany({});
    user = await User.create({
      uid: 'test-user',
      name: 'Test User',
      email: 'user@test.com',
      photos: [{ url: 'photo1.jpg' }, { url: 'photo2.jpg' }],
    });
  });

  const mockLog = {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
  };

  describe('uploadPhoto', () => {
    it('replaces the main photo during incomplete onboarding without exceeding six photos', async () => {
      const photos = Array.from({ length: 6 }, (_, index) => ({
        url: `photos-${user.uid}-existing-${index}.webp`,
        order: index,
        size: 100,
      }));
      user = await User.findOneAndUpdate(
        { uid: user.uid },
        { $set: { photos, totalPhotoSize: 600, isOnboardingComplete: false } },
        { new: true }
      );
      const imageBuffer = await sharp({
        create: { width: 8, height: 8, channels: 3, background: '#cc6699' },
      }).png().toBuffer();
      const req = httpMocks.createRequest({
        method: 'POST',
        url: '/api/users/photos',
        file: {
          originalname: 'main.png',
          mimetype: 'image/png',
          size: imageBuffer.length,
          buffer: imageBuffer,
        },
        user,
        log: mockLog,
      });
      const res = httpMocks.createResponse();

      await uploadPhoto(req, res);

      expect(res.statusCode).toBe(200);
      const storedUser = await User.findOne({ uid: user.uid });
      expect(storedUser.photos).toHaveLength(6);
      expect(storedUser.photos[0].url).toMatch(new RegExp(`^photos-${user.uid}-\\d+\\.webpconst { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const httpMocks = require('node-mocks-http');
const {
  updateCurrentUserProfile,
  uploadPhoto,
  updatePhotoOrder,
  deletePhoto,
  getUserProfile,
} = require('../controllers/usersController');
const User = require('../models/User');
const { deleteFile, uploadFile } = require('../services/s3Service');
const sharp = require('sharp');

jest.mock('../services/s3Service', () => ({
    deleteFile: jest.fn(),
    uploadFile: jest.fn(),
}));

jest.mock('../services/socket', () => ({
    getIO: jest.fn(() => ({
        to: jest.fn().mockReturnThis(),
        emit: jest.fn(),
    })),
}));

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const mongoUri = mongoServer.getUri();
  await mongoose.connect(mongoUri, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

describe('Users Controller', () => {
  let user;

  beforeEach(async () => {
    jest.clearAllMocks();
    await User.deleteMany({});
    user = await User.create({
      uid: 'test-user',
      name: 'Test User',
      email: 'user@test.com',
      photos: [{ url: 'photo1.jpg' }, { url: 'photo2.jpg' }],
    });
  });

  const mockLog = {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
  };

));
      expect(storedUser.photos.slice(1).map(photo => photo.url)).toEqual(photos.slice(1).map(photo => photo.url));
      expect(storedUser.totalPhotoSize).toBe(500 + storedUser.photos[0].size);
      expect(uploadFile).toHaveBeenCalledTimes(1);
      expect(deleteFile).toHaveBeenCalledWith(photos[0].url);
    });

    it('keeps the six-photo upload limit for completed profiles', async () => {
      user = await User.findOneAndUpdate(
        { uid: user.uid },
        { $set: { photos: Array.from({ length: 6 }, (_, index) => ({ url: `photo-${index}.webp` })), isOnboardingComplete: true } },
        { new: true }
      );
      const req = httpMocks.createRequest({
        method: 'POST',
        url: '/api/users/photos',
        file: { originalname: 'main.png', mimetype: 'image/png', size: 10, buffer: Buffer.from('unused') },
        user,
        log: mockLog,
      });
      const res = httpMocks.createResponse();

      await uploadPhoto(req, res);

      expect(res.statusCode).toBe(400);
      expect(res._getJSONData().message).toBe('You have reached the maximum of 6 photos.');
      expect(uploadFile).not.toHaveBeenCalled();
    });
  });

  describe('updateCurrentUserProfile', () => {
    it('should return the full photo URL after updating the profile', async () => {
      const req = httpMocks.createRequest({
        method: 'PUT',
        url: '/api/users/me',
        body: {
          bio: 'New bio',
        },
        user: user,
        log: mockLog,
      });
      const res = httpMocks.createResponse();

      await updateCurrentUserProfile(req, res);

      const responseData = res._getJSONData();
      expect(res.statusCode).toBe(200);
      expect(responseData.photos[0].url).toContain('https://');
    });
  });

    it('persists height from the onboarding badges payload', async () => {
      const req = httpMocks.createRequest({
        method: 'PUT',
        url: '/api/users/me',
        body: { badges: { height: 173 } },
        user,
        log: mockLog,
      });
      const res = httpMocks.createResponse();

      await updateCurrentUserProfile(req, res);

      expect(res.statusCode).toBe(200);
      const storedUser = await User.findOne({ uid: user.uid });
      expect(storedUser.badges.height).toBe(173);
    });

    it('persists the selected dating preference from onboarding', async () => {
      const req = httpMocks.createRequest({
        method: 'PUT',
        url: '/api/users/me',
        body: { preference: 'Female' },
        user,
        log: mockLog,
      });
      const res = httpMocks.createResponse();

      await updateCurrentUserProfile(req, res);

      expect(res.statusCode).toBe(200);
      const storedUser = await User.findOne({ uid: user.uid });
      expect(storedUser.preference).toBe('Female');
    });

    it('persists a sexual orientation value supported by the user schema', async () => {
      const req = httpMocks.createRequest({
        method: 'PUT',
        url: '/api/users/me',
        body: { sexualOrientation: 'Straight / Heterosexual' },
        user,
        log: mockLog,
      });
      const res = httpMocks.createResponse();

      await updateCurrentUserProfile(req, res);

      expect(res.statusCode).toBe(200);
      const storedUser = await User.findOne({ uid: user.uid });
      expect(storedUser.sexualOrientation).toBe('Straight / Heterosexual');
    });

  describe('updatePhotoOrder', () => {
    it('should return the full photo URL after updating photo order', async () => {
        const req = httpMocks.createRequest({
            method: 'PUT',
            url: '/api/users/photos/order',
            body: {
                photos: [{ url: 'photo2.jpg' }, { url: 'photo1.jpg' }],
            },
            user: user,
            log: mockLog,
        });
        const res = httpMocks.createResponse();

        await updatePhotoOrder(req, res);

        const responseData = res._getJSONData();
        expect(res.statusCode).toBe(200);
        expect(responseData.photos[0].url).toContain('https://');
    });
  });


    it('rejects photo order payloads containing assets not owned by the user', async () => {
      const req = httpMocks.createRequest({
        method: 'PUT',
        url: '/api/users/photos/order',
        body: {
          photos: [{ url: 'photo2.jpg' }, { url: 'photos-another-user-secret.webp' }],
        },
        user,
        log: mockLog,
      });
      const res = httpMocks.createResponse();

      await updatePhotoOrder(req, res);

      expect(res.statusCode).toBe(400);
      const storedUser = await User.findOne({ uid: user.uid });
      expect(storedUser.photos.map(photo => photo.url)).toEqual(['photo1.jpg', 'photo2.jpg']);
    });

    it('allows reordering existing photos without accepting client metadata changes', async () => {
      const req = httpMocks.createRequest({
        method: 'PUT',
        url: '/api/users/photos/order',
        body: {
          photos: [
            { url: 'photo2.jpg', size: 999999, order: 0 },
            { url: 'photo1.jpg', size: 1, order: 1 },
          ],
        },
        user,
        log: mockLog,
      });
      const res = httpMocks.createResponse();

      await updatePhotoOrder(req, res);

      expect(res.statusCode).toBe(200);
      const storedUser = await User.findOne({ uid: user.uid });
      expect(storedUser.photos.map(photo => photo.url)).toEqual(['photo2.jpg', 'photo1.jpg']);
      expect(storedUser.photos.map(photo => photo.size)).toEqual([undefined, undefined]);
    });

    describe('deletePhoto', () => {
    it('should return the full photo URL after deleting a photo', async () => {
        const req = httpMocks.createRequest({
            method: 'DELETE',
            url: '/api/users/photos',
            body: {
                photoUrl: 'photo1.jpg',
            },
            user: user,
            log: mockLog,
        });
        const res = httpMocks.createResponse();

        await deletePhoto(req, res);

        const responseData = res._getJSONData();
        expect(res.statusCode).toBe(200);
        expect(responseData.photos[0].url).toContain('https://');
    });

    it('retries storage cleanup when the photo was already unlinked from the profile', async () => {
      const orphanedKey = `photos-${user.uid}-orphan.webp`;
      const req = httpMocks.createRequest({
        method: 'DELETE',
        url: '/api/users/photos',
        body: { photoUrl: orphanedKey },
        user,
        log: mockLog,
      });
      const res = httpMocks.createResponse();

      await deletePhoto(req, res);

      expect(res.statusCode).toBe(200);
      expect(res._getJSONData()).toEqual({ success: true, alreadyUnlinked: true });
      expect(deleteFile).toHaveBeenCalledWith(orphanedKey);
    });

    it('does not delete an unlinked photo key belonging to another user', async () => {
      const req = httpMocks.createRequest({
        method: 'DELETE',
        url: '/api/users/photos',
        body: { photoUrl: 'photos-someone-else-orphan.webp' },
        user,
        log: mockLog,
      });
      const res = httpMocks.createResponse();

      await deletePhoto(req, res);

      expect(res.statusCode).toBe(404);
      expect(deleteFile).not.toHaveBeenCalledWith('photos-someone-else-orphan.webp');
    });
  });

  describe('getUserProfile', () => {
    it('should return the full photo URL when getting a user profile', async () => {
        const req = httpMocks.createRequest({
            method: 'GET',
            url: `/api/users/${user.uid}`,
            params: {
                userId: user.uid,
            },
            user: user,
            log: mockLog,
        });
        const res = httpMocks.createResponse();

        await getUserProfile(req, res);

        const responseData = res._getJSONData();
        expect(res.statusCode).toBe(200);
        expect(responseData.photos[0].url).toContain('https://');
    });
  });
});
