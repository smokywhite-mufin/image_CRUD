const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

// Initialize Express application
const application = express();
const PORT = 5000;

// --- Middleware Setup ---
application.use(cors());
// Increase JSON limit to allow large Base64 strings (e.g., 50MB)
application.use(express.json({ limit: '50mb' }));
application.use(express.urlencoded({ extended: true, limit: '50mb' }));

// --- File Storage Setup ---
const UPLOAD_FOLDER = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOAD_FOLDER)) {
    fs.mkdirSync(UPLOAD_FOLDER);
}

// Helper function to save Base64 image to disk
function saveBase64Image(base64String) {
    const matches = base64String.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);

    if (!matches || matches.length !== 3) {
        throw new Error('Invalid Base64 string');
    }

    const type = matches[1];
    const data = Buffer.from(matches[2], 'base64');

    let extension = 'png';
    if (type === 'image/jpeg') extension = 'jpg';
    else if (type === 'image/gif') extension = 'gif';

    const filename = `${Date.now()}-${Math.round(Math.random() * 1E9)}.${extension}`;
    const filePath = path.join(UPLOAD_FOLDER, filename);

    fs.writeFileSync(filePath, data);
    return filename;
}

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
application.post('/api/images', (request, response) => {
    const { title, description, image } = request.body;

    if (!title) {
        return response.status(400).json({ error: 'Title is required' });
    }
    if (!image) {
        return response.status(400).json({ error: 'Image is required' });
    }

    try {
        const filename = saveBase64Image(image);
        const sqlQuery = 'INSERT INTO images (title, description, filename) VALUES (?, ?, ?)';
        const parameters = [title, description, filename];

        database.run(sqlQuery, parameters, function (error) {
            if (error) {
                response.status(500).json({ error: error.message });
                return;
            }
            response.status(201).json({
                id: this.lastID,
                title: title,
                description: description,
                filename: filename
            });
        });
    } catch (error) {
        response.status(500).json({ error: 'Failed to save image: ' + error.message });
    }
});

// Update an existing image
application.put('/api/images/:id', (request, response) => {
    const imageId = request.params.id;
    const { title, description, image } = request.body;

    // Find existing image
    database.get('SELECT * FROM images WHERE id = ?', [imageId], (error, existingImage) => {
        if (error) return response.status(500).json({ error: error.message });
        if (!existingImage) return response.status(404).json({ error: 'Image not found' });

        let newFilename = existingImage.filename;

        try {
            if (image) {
                // Delete old file
                const oldFilePath = path.join(UPLOAD_FOLDER, existingImage.filename);
                if (fs.existsSync(oldFilePath)) {
                    fs.unlinkSync(oldFilePath);
                }
                // Save new file
                newFilename = saveBase64Image(image);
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
        } catch (error) {
            response.status(500).json({ error: 'Failed to save image: ' + error.message });
        }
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
