import { Readable, Writable } from 'node:stream';
import { promisify } from 'node:util';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CloudinaryStorage } from '../utils/cloudinaryStorage.js';

test('streams artwork to the configured folder and preserves route file metadata', async () => {
  const params = { folder: 'test-artwork', allowed_formats: ['png'] };
  const cloudinary = { uploader: {
    upload_stream: (received, callback) => {
      assert.deepEqual(received, params);
      const chunks = [];
      return new Writable({
        write(chunk, _encoding, done) {
          chunks.push(chunk);
          done();
        },
        final(done) {
          assert.equal(Buffer.concat(chunks).toString(), 'sample artwork');
          callback(null, { secure_url: 'https://example.test/artwork.png', public_id: 'test-artwork/sample', bytes: 14 });
          done();
        },
      });
    },
    destroy: (name, options, callback) => {
      assert.equal(name, 'test-artwork/sample');
      assert.deepEqual(options, { invalidate: true });
      callback();
    },
  } };
  const storage = new CloudinaryStorage({ cloudinary, params });

  const upload = await promisify(storage._handleFile.bind(storage))({}, { stream: Readable.from(['sample artwork']) });
  assert.deepEqual(upload, { path: 'https://example.test/artwork.png', size: 14, filename: 'test-artwork/sample' });
  await promisify(storage._removeFile.bind(storage))({}, upload);
});

test('propagates image upload errors to the request', async () => {
  const cloudinary = { uploader: {
    upload_stream: () => new Writable({
      write(_chunk, _encoding, done) {
        done(new Error('upload failed'));
      },
    }),
  } };
  const storage = new CloudinaryStorage({ cloudinary, params: {} });
  await assert.rejects(promisify(storage._handleFile.bind(storage))({}, { stream: Readable.from(['art']) }), /upload failed/);
});
