const express = require('express');
const AWS = require('aws-sdk');
const router = express.Router();

const s3 = new AWS.S3({
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  region: process.env.AWS_REGION
});

const BUCKET_NAME = process.env.S3_BUCKET_NAME;
const TEXTS_PREFIX = 'texts/';

// Helper function to ensure all paths are within texts/ directory
function ensureTextsPrefix(path) {
  if (!path) return TEXTS_PREFIX;
  
  // Remove any leading slash
  path = path.replace(/^\/+/, '');
  
  // If path doesn't start with texts/, prepend it
  if (!path.startsWith(TEXTS_PREFIX)) {
    path = TEXTS_PREFIX + path;
  }
  
  return path;
}

// Helper function to validate that a key is within texts/ directory
function validateTextsPath(key) {
  if (!key || !key.startsWith(TEXTS_PREFIX)) {
    throw new Error('Access denied: Files must be within texts/ directory');
  }
  return true;
}

// Helper function to sort files with numeric names numerically
function sortFilesNumerically(files) {
  return files.sort((a, b) => {
    // Extract base name without .txt extension
    const getBaseName = (name) => name.replace(/\.txt$/i, '');
    const baseA = getBaseName(a.name);
    const baseB = getBaseName(b.name);
    
    // Check if both are numeric
    const numA = /^\d+$/.test(baseA) ? parseInt(baseA, 10) : null;
    const numB = /^\d+$/.test(baseB) ? parseInt(baseB, 10) : null;
    
    if (numA !== null && numB !== null) {
      // Both are numeric - sort numerically
      return numA - numB;
    } else if (numA !== null) {
      // A is numeric, B is not - numeric files come first
      return -1;
    } else if (numB !== null) {
      // B is numeric, A is not - numeric files come first
      return 1;
    } else {
      // Neither is numeric - sort alphabetically
      return a.name.localeCompare(b.name);
    }
  });
}

router.get('/list', async (req, res) => {
  try {
    const requestedPrefix = req.query.prefix || '';
    const fullPrefix = ensureTextsPrefix(requestedPrefix);
    
    const params = {
      Bucket: BUCKET_NAME,
      Prefix: fullPrefix,
      Delimiter: '/'
    };

    const data = await s3.listObjectsV2(params).promise();
    
    const folders = (data.CommonPrefixes || []).map(prefix => ({
      name: prefix.Prefix.replace(fullPrefix, '').replace('/', ''),
      path: prefix.Prefix.replace(TEXTS_PREFIX, ''), // Remove texts/ from path for frontend
      type: 'folder'
    }));

    let files = (data.Contents || [])
      .filter(item => item.Key !== fullPrefix && item.Key.endsWith('/') === false)
      .map(item => ({
        name: item.Key.replace(fullPrefix, ''),
        path: item.Key.replace(TEXTS_PREFIX, ''), // Remove texts/ from path for frontend
        size: item.Size,
        lastModified: item.LastModified,
        type: 'file'
      }));

    // Sort files - numeric filenames (with or without .txt) sorted numerically
    files = sortFilesNumerically(files);

    // Sort folders alphabetically
    folders.sort((a, b) => a.name.localeCompare(b.name));

    res.json({
      folders,
      files,
      currentPath: requestedPrefix // Return the frontend path without texts/
    });
  } catch (error) {
    console.error('Error listing S3 objects:', error);
    res.status(500).json({ error: 'Failed to list files' });
  }
});

router.get('/search', async (req, res) => {
  try {
    const searchTerm = req.query.q || '';
    const requestedPrefix = req.query.prefix || '';
    const fullPrefix = ensureTextsPrefix(requestedPrefix);
    
    const params = {
      Bucket: BUCKET_NAME,
      Prefix: fullPrefix
    };

    const data = await s3.listObjectsV2(params).promise();
    
    let files = (data.Contents || [])
      .filter(item => 
        item.Key.startsWith(TEXTS_PREFIX) && 
        !item.Key.endsWith('/') &&
        item.Key.toLowerCase().includes(searchTerm.toLowerCase())
      )
      .map(item => ({
        name: item.Key.replace(TEXTS_PREFIX, ''),
        path: item.Key.replace(TEXTS_PREFIX, ''), // Remove texts/ from path for frontend
        size: item.Size,
        lastModified: item.LastModified,
        type: 'file'
      }));

    // Apply the same numeric sorting as in list route
    files = sortFilesNumerically(files);

    res.json({ files });
  } catch (error) {
    console.error('Error searching S3:', error);
    res.status(500).json({ error: 'Search failed' });
  }
});

router.get('/file', async (req, res) => {
  try {
    const requestedKey = req.query.key;
    if (!requestedKey) {
      return res.status(400).json({ error: 'File key is required' });
    }

    const fullKey = ensureTextsPrefix(requestedKey);
    validateTextsPath(fullKey);

    const params = {
      Bucket: BUCKET_NAME,
      Key: fullKey
    };

    const data = await s3.getObject(params).promise();
    const content = data.Body.toString('utf-8');
    
    res.json({
      content,
      key: requestedKey, // Return the frontend key without texts/
      contentType: data.ContentType,
      lastModified: data.LastModified
    });
  } catch (error) {
    console.error('Error getting file:', error);
    if (error.message.includes('Access denied')) {
      res.status(403).json({ error: error.message });
    } else {
      res.status(500).json({ error: 'Failed to get file' });
    }
  }
});

router.post('/file', async (req, res) => {
  try {
    const { key: requestedKey, content } = req.body;
    
    if (!requestedKey || content === undefined) {
      return res.status(400).json({ error: 'File key and content are required' });
    }

    const fullKey = ensureTextsPrefix(requestedKey);
    validateTextsPath(fullKey);

    const params = {
      Bucket: BUCKET_NAME,
      Key: fullKey,
      Body: content,
      ContentType: 'text/plain'
    };

    await s3.putObject(params).promise();
    
    res.json({ success: true, message: 'File saved successfully' });
  } catch (error) {
    console.error('Error saving file:', error);
    if (error.message.includes('Access denied')) {
      res.status(403).json({ error: error.message });
    } else {
      res.status(500).json({ error: 'Failed to save file' });
    }
  }
});

router.delete('/file', async (req, res) => {
  try {
    const requestedKey = req.query.key;
    if (!requestedKey) {
      return res.status(400).json({ error: 'File key is required' });
    }

    const fullKey = ensureTextsPrefix(requestedKey);
    validateTextsPath(fullKey);

    const params = {
      Bucket: BUCKET_NAME,
      Key: fullKey
    };

    await s3.deleteObject(params).promise();
    
    res.json({ success: true, message: 'File deleted successfully' });
  } catch (error) {
    console.error('Error deleting file:', error);
    if (error.message.includes('Access denied')) {
      res.status(403).json({ error: error.message });
    } else {
      res.status(500).json({ error: 'Failed to delete file' });
    }
  }
});

// Create a new empty file
router.post('/create', async (req, res) => {
  try {
    const { fileName, currentPath } = req.body;
    
    if (!fileName) {
      return res.status(400).json({ error: 'File name is required' });
    }
    
    // Ensure the file has .txt extension
    const finalFileName = fileName.endsWith('.txt') ? fileName : `${fileName}.txt`;
    
    // Build the full key with current path (ensure trailing slash)
    const formattedCurrentPath = currentPath && !currentPath.endsWith('/') ? `${currentPath}/` : currentPath;
    const relativePath = formattedCurrentPath ? `${formattedCurrentPath}${finalFileName}` : finalFileName;
    const fullKey = ensureTextsPrefix(relativePath);
    validateTextsPath(fullKey);
    
    // Check if file already exists
    try {
      await s3.headObject({ Bucket: BUCKET_NAME, Key: fullKey }).promise();
      return res.status(409).json({ error: 'A file with this name already exists' });
    } catch (headError) {
      // File doesn't exist, which is what we want
      if (headError.code !== 'NotFound') {
        throw headError;
      }
    }
    
    // Create empty file
    const params = {
      Bucket: BUCKET_NAME,
      Key: fullKey,
      Body: '',
      ContentType: 'text/plain'
    };
    
    await s3.putObject(params).promise();
    
    res.json({ 
      success: true, 
      message: 'File created successfully',
      fileName: finalFileName,
      path: relativePath
    });
  } catch (error) {
    console.error('Error creating file:', error);
    if (error.message.includes('Access denied')) {
      res.status(403).json({ error: error.message });
    } else {
      res.status(500).json({ error: 'Failed to create file' });
    }
  }
});

// Rename a file
router.post('/rename', async (req, res) => {
  try {
    const { oldKey, newName, currentPath } = req.body;
    
    if (!oldKey || !newName) {
      return res.status(400).json({ error: 'Both old key and new name are required' });
    }
    
    // Ensure the new file has .txt extension
    const finalNewName = newName.endsWith('.txt') ? newName : `${newName}.txt`;
    
    // Build the full old key - the frontend sends path without texts/ prefix
    const oldFullKey = ensureTextsPrefix(oldKey);
    
    // Build the new key with current path (ensure trailing slash)
    const formattedCurrentPath = currentPath && !currentPath.endsWith('/') ? `${currentPath}/` : currentPath;
    const newRelativePath = formattedCurrentPath ? `${formattedCurrentPath}${finalNewName}` : finalNewName;
    const newFullKey = ensureTextsPrefix(newRelativePath);
    
    validateTextsPath(oldFullKey);
    validateTextsPath(newFullKey);
    
    // Check if new name already exists
    try {
      await s3.headObject({ Bucket: BUCKET_NAME, Key: newFullKey }).promise();
      return res.status(409).json({ error: 'A file with this name already exists' });
    } catch (headError) {
      // File doesn't exist, which is what we want
      if (headError.code !== 'NotFound') {
        throw headError;
      }
    }
    
    // First, verify the old file exists
    try {
      await s3.headObject({ Bucket: BUCKET_NAME, Key: oldFullKey }).promise();
    } catch (headError) {
      return res.status(404).json({ error: `Source file not found: ${oldKey}` });
    }
    
    // Copy the file to new location
    const copyParams = {
      Bucket: BUCKET_NAME,
      CopySource: `${BUCKET_NAME}/${oldFullKey}`,
      Key: newFullKey
    };
    
    await s3.copyObject(copyParams).promise();
    
    // Delete the old file
    const deleteParams = {
      Bucket: BUCKET_NAME,
      Key: oldFullKey
    };
    
    await s3.deleteObject(deleteParams).promise();
    
    res.json({ 
      success: true, 
      message: 'File renamed successfully',
      newName: finalNewName,
      newPath: newRelativePath
    });
  } catch (error) {
    console.error('Error renaming file:', error);
    if (error.message.includes('Access denied')) {
      res.status(403).json({ error: error.message });
    } else {
      res.status(500).json({ error: 'Failed to rename file' });
    }
  }
});

module.exports = router;