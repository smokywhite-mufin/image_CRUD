import express, { Request, Response } from 'express';
import cors from 'cors';
import sqlite3 from 'sqlite3';
import path from 'path';
import fs from 'fs';
import multer from 'multer';

// --- Type Definitions ---
interface ImageRecord {
    id: number;
    title: string;
    description: string | null;
    filename: string;
    created_at: string;
}

// --- Database Wrapper (Promisified) ---
class Database {
    private db: sqlite3.Database;

    constructor(dbPath: string) {
        this.db = new sqlite3.Database(dbPath, (err) => {
            if (err) {
                console.error('Error opening database', err.message);
            } else {
                console.log('Connected to the SQLite database.');
                this.init();
            }
        });
    }

    private init() {
        this.run(`CREATE TABLE IF NOT EXISTS images (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            description TEXT,
            filename TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`).catch(err => {
            console.error('Error initializing database schema:', err);
        });
    }

    public run(sql: string, params: any[] = []): Promise<{ lastID: number, changes: number }> {
        return new Promise((resolve, reject) => {
            this.db.run(sql, params, function (err) {
                if (err) return reject(err);
                resolve({ lastID: this.lastID, changes: this.changes });
            });
        });
    }

    public all<T>(sql: string, params: any[] = []): Promise<T[]> {
        return new Promise((resolve, reject) => {
            this.db.all(sql, params, (err, rows) => {
                if (err) return reject(err);
                resolve(rows as T[]);
            });
        });
    }

    public get<T>(sql: string, params: any[] = []): Promise<T | undefined> {
        return new Promise((resolve, reject) => {
            this.db.get(sql, params, (err, row) => {
                if (err) return reject(err);
                resolve(row as T);
            });
        });
    }
}

// --- App Setup ---
const app = express();
const PORT = 5000;
const UPLOAD_FOLDER = path.join(__dirname, 'uploads');
const DB_PATH = path.join(__dirname, 'images.db');

// Ensure upload directory exists
if (!fs.existsSync(UPLOAD_FOLDER)) {
    fs.mkdirSync(UPLOAD_FOLDER);
}

const db = new Database(DB_PATH);

// --- Middleware ---
app.use(cors());
app.use(express.json()); // No custom limit needed for standard JSON data
app.use(express.urlencoded({ extended: true }));

// --- Multer Storage Config ---
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, UPLOAD_FOLDER);
    },
    filename: (req, file, cb) => {
        const extension = path.extname(file.originalname) || '.png';
        const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1E9)}`;
        cb(null, `${uniqueSuffix}${extension}`);
    }
});

const upload = multer({ storage: storage });

// --- Helper Functions ---
const deleteFile = (filename: string) => {
    const filePath = path.join(UPLOAD_FOLDER, filename);
    if (fs.existsSync(filePath)) {
        try {
            fs.unlinkSync(filePath);
        } catch (err) {
            console.error(`Failed to delete file: ${filePath}`, err);
        }
    }
};

// --- Static Files ---
app.use('/uploads', express.static(UPLOAD_FOLDER));

// --- API Endpoints ---

// List all images
app.get('/api/images', async (req: Request, res: Response) => {
    try {
        const sqlQuery = 'SELECT * FROM images ORDER BY created_at DESC';
        const rows = await db.all<ImageRecord>(sqlQuery);
        res.json(rows);
    } catch (error: any) {
        res.status(500).json({ error: error.message });
    }
});

// Upload a new image
app.post('/api/images', upload.single('image'), async (req: Request, res: Response): Promise<any> => {
    const { title, description } = req.body;
    const file = req.file;

    if (!title) {
        // If file was uploaded but validation failed, delete it
        if (file) deleteFile(file.filename);
        return res.status(400).json({ error: 'Title is required' });
    }
    if (!file) {
        return res.status(400).json({ error: 'Image file is required' });
    }

    try {
        const sqlQuery = 'INSERT INTO images (title, description, filename) VALUES (?, ?, ?)';
        const result = await db.run(sqlQuery, [title, description, file.filename]);

        res.status(201).json({
            id: result.lastID,
            title,
            description,
            filename: file.filename
        });
    } catch (error: any) {
        // If DB insert fails, cleanup the uploaded file
        deleteFile(file.filename);
        res.status(500).json({ error: error.message });
    }
});

// Update an existing image
app.put('/api/images/:id', upload.single('image'), async (req: Request, res: Response): Promise<any> => {
    const imageId = req.params.id;
    const { title, description } = req.body;
    const file = req.file;

    try {
        // Find existing image
        const existingImage = await db.get<ImageRecord>('SELECT * FROM images WHERE id = ?', [imageId]);

        if (!existingImage) {
            // Check if a new file was uploaded and delete it since operation failed
            if (file) deleteFile(file.filename);
            return res.status(404).json({ error: 'Image not found' });
        }

        let newFilename = existingImage.filename;

        // If new image provided, handle file swap
        if (file) {
            deleteFile(existingImage.filename); // Delete old file
            newFilename = file.filename;        // Set new filename
        }

        const sqlQuery = 'UPDATE images SET title = ?, description = ?, filename = ? WHERE id = ?';
        const params = [
            title || existingImage.title,
            description || existingImage.description,
            newFilename,
            imageId
        ];

        await db.run(sqlQuery, params);

        res.json({
            message: 'Image updated successfully',
            filename: newFilename
        });

    } catch (error: any) {
        // If something went wrong and we uploaded a new file, clean it up
        if (file) deleteFile(file.filename);
        res.status(500).json({ error: 'Failed to update image: ' + error.message });
    }
});

// Delete an image
app.delete('/api/images/:id', async (req: Request, res: Response): Promise<any> => {
    const imageId = req.params.id;

    try {
        const existingImage = await db.get<ImageRecord>('SELECT * FROM images WHERE id = ?', [imageId]);

        if (!existingImage) {
            return res.status(404).json({ error: 'Image not found' });
        }

        // Delete file
        deleteFile(existingImage.filename);

        // Delete database record
        await db.run('DELETE FROM images WHERE id = ?', [imageId]);

        res.json({ message: 'Image deleted successfully' });
    } catch (error: any) {
        res.status(500).json({ error: error.message });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
