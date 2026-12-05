# 📚 Course Resource Directory

A web app to **save study links, categorize them and bookmark resources**.
Built for the ADBMS Firebase assignment using **Firebase Authentication** and **Cloud Firestore** (free Spark plan).

- **Live demo:** `PASTE_YOUR_VERCEL_LINK_HERE`
- **Firebase Project ID:** `PASTE_YOUR_PROJECT_ID_HERE`

## Features

- Register, login, logout and password reset (Firebase Authentication, email/password)
- **Resources (full CRUD):** add, view, edit and delete study links (title, URL, description, category)
- **Categories (full CRUD):** create, rename and delete categories; deleting a category moves its resources to *Uncategorized* using an atomic batch write
- **Bookmarks:** star or unstar any resource, with a "Bookmarked" filter
- Filter by category, plus search by title, link, description or category
- Real-time updates using Firestore `onSnapshot` listeners
- **Private data:** every user can read and write only their own documents (enforced by Firestore Security Rules)

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript (ES modules, no build step) |
| Auth | Firebase Authentication (Email/Password) |
| Database | Cloud Firestore (NoSQL) |
| Hosting | Vercel (static site) |

## Database design (Firestore)

### Collection `categories`
| Field | Type | Description |
|---|---|---|
| `uid` | string | Owner (Firebase Auth user ID) |
| `name` | string | Category name (1-40 chars) |
| `createdAt` | timestamp | Server timestamp |

### Collection `resources`
| Field | Type | Description |
|---|---|---|
| `uid` | string | Owner (Firebase Auth user ID) |
| `title` | string | Resource title (1-120 chars) |
| `url` | string | http/https link (max 2048 chars) |
| `description` | string | Optional note (max 500 chars) |
| `categoryId` | string | ID of a `categories` document, or `""` for Uncategorized |
| `bookmarked` | boolean | Bookmark flag |
| `createdAt` | timestamp | Server timestamp |
| `updatedAt` | timestamp | Server timestamp |

**Relationship:** one user has many categories; one category has many resources (`resources.categoryId` references `categories` document ID); one user has many resources.

```
Auth User (uid) 1 ──── * categories 1 ──── * resources * ──── 1 Auth User (uid)
```

Queries use only equality filters (`where("uid", "==", uid)`), so **no composite indexes are required**.

## Security Rules

See [`firestore.rules`](firestore.rules). Summary:
- Only signed-in users can access data, and only documents where `uid == request.auth.uid`
- `uid` cannot be changed after creation, and `createdAt` is immutable
- Field validation: allowed keys only, types, length limits, URL must start with `http://` or `https://`
- Everything not listed is denied by default

## Run locally

ES modules need a web server (opening `index.html` directly will not work):

```bash
# any one of these
npx serve .
python -m http.server 5500
```
Then open `http://localhost:3000` (serve) or `http://localhost:5500` (python).

## Setup your own Firebase project

1. Go to <https://console.firebase.google.com> -> **Add project** (stay on the free **Spark** plan).
2. **Build -> Authentication -> Get started -> Sign-in method** -> enable **Email/Password**.
3. **Build -> Firestore Database -> Create database** -> choose a location -> start in **production mode**.
4. Firestore -> **Rules** tab -> paste the contents of `firestore.rules` -> **Publish**.
5. **Project settings -> General -> Your apps -> Web (`</>`)** -> register the app and copy the config into `firebase-config.js`.
6. After deploying, add your Vercel domain in **Authentication -> Settings -> Authorized domains**.

## Deploy on Vercel

1. Push this project to a public GitHub repository.
2. On <https://vercel.com> -> **Add New -> Project** -> import the repository.
3. Framework Preset: **Other**. Leave build command and output directory empty. Click **Deploy**.

## Project structure

```
index.html          UI (login/register + dashboard)
style.css           Styling
app.js              Auth, Firestore CRUD, rendering
firebase-config.js  Firebase web config (replace with yours)
firestore.rules     Firestore Security Rules
README.md           Documentation
```

## Author

- Name: `YOUR NAME`
- Class / Section: `YOUR CLASS - SECTION`
- Roll Number: `YOUR ROLL NUMBER`
