/**
 * Migration: Change profile_image from VARCHAR(255) to TEXT
 * Required for storing base64 profile images (VARCHAR(255) truncates them)
 * Run: node db/migrate-profile-image.js
 */
const pool = require('./config');

const migrate = async () => {
  try {
    console.log('🔄 Migrating profile_image column to TEXT...');
    await pool.query(`
      ALTER TABLE supervisors 
      ALTER COLUMN profile_image TYPE TEXT
    `);
    console.log('✅ Migration complete: profile_image can now store full base64 images');
  } catch (error) {
    if (error.code === '42701' || error.message?.includes('already')) {
      console.log('ℹ️ Column may already be TEXT, skipping');
    } else {
      console.error('❌ Migration failed:', error.message);
      process.exit(1);
    }
  } finally {
    await pool.end();
  }
};

migrate();
