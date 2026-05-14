# Log in as Karim and see assigned tasks

## 1. Ensure Karim exists in the Worker backend

Karim is included in the seed data. If you haven’t seeded yet:

```bash
cd worker/backend
npm install
# Set DB credentials in .env if needed (see .env.example)
node src/db/migrate.js   # if needed
node src/db/seed.js
```

After seeding, Karim’s account:

- **Email:** `karim@plantation.com`
- **Password:** `password123`
- **Employee ID:** `KARIM01`

## 2. Start the Worker backend

From the Worker backend folder:

```bash
cd worker/backend
npm start
```

The API runs at `http://localhost:3000` (or your configured port). The Worker app uses this for login and tasks.

## 3. Point the Supervisor app at the Worker backend

So that “Assign task” in the Supervisor app creates jobs in the Worker backend, set the shared config to the Worker API:

- In **`shared/config.js`** set:
  - `BASE_URL = 'http://localhost:3000/api'`  
  (or `http://<your-machine-ip>:3000/api` for a device on the same network)

Then when you assign a task in the Supervisor app, use **Worker ID** as one of:

- Karim’s **email:** `karim@plantation.com`
- Karim’s **employee ID:** `KARIM01`
- Or Karim’s **user id** (UUID) from the Worker backend after he exists

## 4. Log in as Karim in the Worker app

1. Start the Worker app (Expo): from the `worker` folder run `npx expo start`.
2. Open the app (web or device).
3. On the login screen enter:
   - **Email:** `karim@plantation.com`
   - **Password:** `password123`
4. Tap **Login**.

You should land on the main tabs.

## 5. See assigned tasks

- Open the **Tasks** tab (“My Tasks”).
- Tasks assigned to Karim (from the Supervisor app or from the Worker backend) appear here.
- New assignments from the Supervisor app also show up in real time (Socket.IO “newWork”).

If no tasks appear:

- Assign at least one task from the Supervisor app to Worker ID `karim@plantation.com` (or `KARIM01`).
- Ensure the Supervisor app’s `BASE_URL` in `shared/config.js` is the Worker backend (`http://localhost:3000/api`).
- Pull to refresh on the Tasks tab, or wait a few seconds for the list to refresh.

## If Karim isn’t in the seed

You can create Karim via the Worker app:

1. On the login screen, open **Sign up**.
2. Fill in: Name **Karim**, Email **karim@plantation.com**, Password, Employee ID **KARIM01** (and optional phone).
3. After signup, log in with that email and password. His tasks will then show under the Tasks tab when assigned to his user id, email, or employee ID.
