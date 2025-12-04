// Configuration
const API_URL = 'http://localhost:5000/api/images';
const UPLOAD_URL = 'http://localhost:5000/uploads/';

// DOM Elements
const galleryElement = document.getElementById('gallery');
const addButton = document.getElementById('add-btn');
const uploadModal = document.getElementById('upload-modal');
const closeButton = document.querySelector('.close');
const imageForm = document.getElementById('image-form');
const modalTitle = document.getElementById('modal-title');
const imageIdInput = document.getElementById('image-id');
const titleInput = document.getElementById('title');
const descriptionInput = document.getElementById('description');
const imageFileInput = document.getElementById('image');

// --- Initialization ---
document.addEventListener('DOMContentLoaded', fetchAndDisplayImages);

// --- Functions ---

// Fetch all images from the backend and display them
function fetchAndDisplayImages() {
    fetch(API_URL)
        .then(response => response.json())
        .then(images => {
            galleryElement.innerHTML = ''; // Clear current gallery
            images.forEach(image => {
                const imageCard = createImageCardElement(image);
                galleryElement.appendChild(imageCard);
            });
        })
        .catch(error => console.error('Error fetching images:', error));
}

// Create HTML structure for a single image card
function createImageCardElement(image) {
    const cardDiv = document.createElement('div');
    cardDiv.className = 'image-card';
    cardDiv.innerHTML = `
        <img src="${UPLOAD_URL}${image.filename}" alt="${image.title}">
        <div class="card-body">
            <h3 class="card-title">${image.title}</h3>
            <p class="card-text">${image.description || ''}</p>
            <div class="card-actions">
                <button class="btn edit-btn" onclick="openEditModal(${image.id})">Edit</button>
                <button class="btn danger" onclick="deleteImage(${image.id})">Delete</button>
            </div>
        </div>
    `;
    return cardDiv;
}

// --- Helper: Convert File to Base64 ---
function convertFileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result);
        reader.onerror = error => reject(error);
    });
}

// --- Modal Handling ---

addButton.onclick = () => {
    resetFormFields();
    modalTitle.textContent = 'Upload Image';
    uploadModal.classList.add('show');
};

closeButton.onclick = () => {
    uploadModal.classList.remove('show');
};

window.onclick = (event) => {
    if (event.target == uploadModal) {
        uploadModal.classList.remove('show');
    }
};

function resetFormFields() {
    imageForm.reset();
    imageIdInput.value = '';
}

// --- Form Submission ---

imageForm.onsubmit = async (event) => {
    event.preventDefault();

    const imageId = imageIdInput.value;
    const title = titleInput.value;
    const description = descriptionInput.value;
    let imageBase64 = null;

    // If a file is selected, convert it to Base64
    if (imageFileInput.files[0]) {
        try {
            imageBase64 = await convertFileToBase64(imageFileInput.files[0]);
        } catch (error) {
            console.error('Error converting file to Base64:', error);
            return;
        }
    }

    // Prepare JSON payload
    const payload = {
        title: title,
        description: description,
        image: imageBase64 // This will be null if no new file is selected (for updates)
    };

    const requestMethod = imageId ? 'PUT' : 'POST';
    const requestUrl = imageId ? `${API_URL}/${imageId}` : API_URL;

    fetch(requestUrl, {
        method: requestMethod,
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
    })
        .then(response => {
            if (!response.ok) throw new Error('Network response was not ok');
            return response.json();
        })
        .then(() => {
            uploadModal.classList.remove('show');
            fetchAndDisplayImages();
        })
        .catch(error => console.error('Error saving image:', error));
};

// --- Edit and Delete Actions ---

window.openEditModal = (imageId) => {
    fetch(API_URL)
        .then(response => response.json())
        .then(images => {
            const imageToEdit = images.find(img => img.id === imageId);
            if (imageToEdit) {
                imageIdInput.value = imageToEdit.id;
                titleInput.value = imageToEdit.title;
                descriptionInput.value = imageToEdit.description;

                modalTitle.textContent = 'Edit Image';
                uploadModal.classList.add('show');
            }
        });
};

window.deleteImage = (imageId) => {
    if (confirm('Are you sure you want to delete this image?')) {
        fetch(`${API_URL}/${imageId}`, {
            method: 'DELETE'
        })
            .then(response => {
                if (response.ok) {
                    fetchAndDisplayImages();
                } else {
                    alert('Failed to delete image');
                }
            })
            .catch(error => console.error('Error deleting image:', error));
    }
};
