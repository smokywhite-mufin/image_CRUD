const express = require('express');
const cors = require('cors');
const multer = require('multer');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

// Initialize Express application
const application = express();
const PORT = 5000;

// --- Middleware Setup ---
application.use(cors());
application.use(express.json());
application.use(express.urlencoded({ extended: true }));

// --- File Storage Setup ---
const UPLOAD_FOLDER = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOAD_FOLDER)) {
    fs.mkdirSync(UPLOAD_FOLDER);
}

const storageConfiguration = multer.diskStorage({
    destination: (request, file, callback) => {
        callback(null, UPLOAD_FOLDER);
    },
    filename: (request, file, callback) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        callback(null, uniqueSuffix + path.extname(file.originalname)); // 날짜-난수 + 확장자 형식으로 저장
    }
});

const uploadMiddleware = multer({
    storage: storageConfiguration,
    fileFilter: (request, file, callback) => {
        const allowedTypes = /jpeg|jpg|png|gif/;
        const extensionName = allowedTypes.test(path.extname(file.originalname).toLowerCase()); // boolean
        const mimeType = allowedTypes.test(file.mimetype);
        if (extensionName && mimeType) {
            return callback(null, true);
        }
        callback(new Error('Only images are allowed'));
    }
});

// --- Database Setup ---
const database = new sqlite3.Database(path.join(__dirname, 'images.db'), (error) => {
    if (error) {
        console.error('Error opening database', error.message);
    } else {
        console.log('Connected to the SQLite database.');
        database.run(`CREATE TABLE IF NOT EXISTS images (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            description TEXT,
            filename TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);
    }
});

// --- Static Files ---
application.use('/uploads', express.static(UPLOAD_FOLDER));

// --- API Endpoints ---

// List all images
application.get('/api/images', (request, response) => {
    const sqlQuery = 'SELECT * FROM images ORDER BY created_at DESC';

    database.all(sqlQuery, [], (error, rows) => {
        if (error) {
            response.status(500).json({ error: error.message });
            return;
        }
        response.json(rows);
    });
});

// Upload a new image
application.post('/api/images', uploadMiddleware.single('image'), (request, response) => {
    console.log('ff')
    if (!request.file) {
        return response.status(400).json({ error: 'No image uploaded' });
    }

    const { title, description } = request.body;

    if (!title) {
        return response.status(400).json({ error: 'Title is required' });
    }

    const sqlQuery = 'INSERT INTO images (title, description, filename) VALUES (?, ?, ?)';
    const parameters = [title, description, request.file.filename];

    database.run(sqlQuery, parameters, function (error) {
        if (error) {
            response.status(500).json({ error: error.message });
            return;
        }
        response.status(201).json({
            id: this.lastID,
            title: title,
            description: description,
            filename: request.file.filename
        });
    });
});

// Update an existing image
application.put('/api/images/:id', uploadMiddleware.single('image'), (request, response) => {
    const imageId = request.params.id;
    const { title, description } = request.body;

    // Find existing image
    database.get('SELECT * FROM images WHERE id = ?', [imageId], (error, existingImage) => {
        if (error) return response.status(500).json({ error: error.message });
        if (!existingImage) return response.status(404).json({ error: 'Image not found' });

        let newFilename = existingImage.filename;

        if (request.file) {
            // Delete old file
            const oldFilePath = path.join(UPLOAD_FOLDER, existingImage.filename);
            if (fs.existsSync(oldFilePath)) { // 해당 경로 있는지 확인
                fs.unlinkSync(oldFilePath); // 해당 경로 파일 삭제
            }
            newFilename = request.file.filename;
        }

        const sqlQuery = 'UPDATE images SET title = ?, description = ?, filename = ? WHERE id = ?';
        const parameters = [
            title || existingImage.title,
            description || existingImage.description,
            newFilename,
            imageId
        ];

        database.run(sqlQuery, parameters, function (error) {
            if (error) return response.status(500).json({ error: error.message });
            response.json({
                message: 'Image updated successfully',
                filename: newFilename
            });
        });
    });
});

// Delete an image
application.delete('/api/images/:id', (request, response) => {
    const imageId = request.params.id;

    database.get('SELECT * FROM images WHERE id = ?', [imageId], (error, existingImage) => {
        if (error) return response.status(500).json({ error: error.message });
        if (!existingImage) return response.status(404).json({ error: 'Image not found' });

        // Delete file
        const filePath = path.join(UPLOAD_FOLDER, existingImage.filename);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }

        // Delete database record
        database.run('DELETE FROM images WHERE id = ?', [imageId], function (error) {
            if (error) return response.status(500).json({ error: error.message });
            response.json({ message: 'Image deleted successfully' });
        });
    });
});

application.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
