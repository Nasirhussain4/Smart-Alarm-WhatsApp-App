# Smart-Alarm-WhatsApp-App
# Smart Alarm & Automated WhatsApp Messaging System

A full-stack Android application that allows users to create smart alarms, schedule reminders, and send automated WhatsApp messages at specific dates and times using the official Meta WhatsApp Cloud API.

---

## 1. Project Overview

The Smart Alarm & Automated WhatsApp Messaging System is designed to simplify personal reminders and scheduled communication.

Users can create alarms, select dates and times, write custom messages, and schedule WhatsApp messages for future delivery.

The application uses a React Native mobile frontend, Node.js backend, MongoDB database, and Meta WhatsApp Cloud API.

The backend manages scheduled messages and executes them automatically, even when the mobile application is closed.

## 2. Project Objectives

- Develop a user-friendly Android alarm application.
- Provide date and time-based scheduling.
- Implement daily and weekly recurring alarms.
- Enable automatic WhatsApp message scheduling.
- Develop a REST API using Node.js and Express.js.
- Store alarm and message information in MongoDB.
- Integrate the official WhatsApp Cloud API.
- Provide message delivery tracking and history.
- Build a secure and scalable application.

## 3. Technology Stack

| Technology | Purpose |
|---|---|
| React Native | Android application development |
| Expo | Mobile development environment |
| JavaScript | Application programming |
| Node.js | Backend runtime |
| Express.js | REST API development |
| MongoDB Atlas | Cloud database |
| MongoDB Node.js Driver | Database connectivity |
| Meta WhatsApp Cloud API | WhatsApp messaging |
| Expo Notifications | Local notifications |
| AsyncStorage | Local application storage |
| JWT | User authentication (planned) |
| Git & GitHub | Version control |

## 4. Main Features

### A. Smart Alarm Management

- Create new alarms.
- Edit existing alarms.
- Delete alarms.
- Enable and disable alarms.
- Select date and time.
- Set daily recurring alarms.
- Set weekly recurring alarms.
- Select specific weekdays.
- View upcoming alarms.
- Receive local notifications.

### B. WhatsApp Message Scheduling

- Enter recipient WhatsApp number.
- Write a custom message.
- Select message date and time.
- Schedule multiple messages.
- Automatically send scheduled messages using Meta Cloud API.
- Track message status.
- View message history.
- Handle failed messages.
- Cancel scheduled messages.

### C. Backend Management

- REST API development.
- MongoDB database connectivity.
- Store scheduled messages.
- Manage alarm and message records.
- Background scheduling service.
- Automatic message execution.
- Error handling and logging.

### D. Security Features

- Secure API credentials.
- Environment variable configuration.
- User authentication (planned).
- Recipient consent management.
- Message opt-out support.
- Input validation.
- Secure database access.

---

## 5. System Architecture

text
             ANDROID APPLICATION
                     |
                     |
              React Native
                     |
                     |
                REST API
                     |
                     |
             NODE.JS BACKEND
               Express.js
                     |
          +----------+----------+
          |                     |
          |                     |
      MongoDB Atlas       Scheduler
          |                     |
          |                     |
    Store Messages       Check Due Time
                                |
                                |
                       WhatsApp Cloud API
                                |
                                |
                       Recipient WhatsApp


The mobile application communicates with the backend through REST APIs.

MongoDB stores scheduled messages and their delivery information. A continuously running backend scheduler checks pending messages and sends eligible messages through the official Meta WhatsApp Cloud API.

---

# 6. Complete Development Phases

## PHASE 1: Basic Alarm Application

*Status: Completed*

Develop the initial Android application with basic alarm functionality.

Features:
- Create alarm.
- Edit alarm.
- Delete alarm.
- Select date using calendar.
- Select time.
- Daily repeat option.
- Weekly repeat option.
- Select weekdays.
- Enable and disable alarms.
- Search alarms.
- Sort alarms.
- Display countdown.
- Save alarm data using AsyncStorage.
- Local notification integration.

Technologies:
- React Native
- Expo
- JavaScript
- AsyncStorage
- Expo Notifications

## PHASE 2: Notification and Alarm Improvements

*Status: Initial implementation completed; further testing and improvements planned*

Features:
- Notification permission management.
- Android notification configuration.
- One-time notification scheduling.
- Daily notification scheduling.
- Weekly notification scheduling.
- Cancel scheduled notifications.
- Restore notification schedules after app restart.
- Handle disabled and deleted alarms.
- Handle notification scheduling errors.

Technologies:
- Expo Notifications
- React Native
- JavaScript

## PHASE 3: Node.js Backend Development

*Status: Completed*

Develop a separate backend for the mobile application.

Features:
- Create backend project.
- Initialize Node.js.
- Install Express.js.
- Configure CORS.
- Configure environment variables.
- Create Express server.
- Develop REST API structure.
- Implement error handling.
- Configure backend port.
- Test API endpoints.

Technologies:
- Node.js
- Express.js
- JavaScript
- dotenv
- CORS

## PHASE 4: MongoDB Database Integration

*Status: Completed (with in-memory fallback for local testing when MONGODB_URI is unset)*

Connect the backend with MongoDB Atlas.

Features:
- Create MongoDB Atlas project.
- Create free database deployment.
- Configure database user.
- Configure network access.
- Connect MongoDB with Node.js.
- Create database collections.
- Store scheduled messages.
- Retrieve message records.
- Update message records.
- Delete scheduled messages.

Planned collections:

1. Users
2. Alarms
3. ScheduledMessages
4. MessageHistory

Technologies:
- MongoDB Atlas
- MongoDB Node.js Driver

## PHASE 5: WhatsApp Cloud API Integration

*Status: Completed (supports Meta Cloud API, templates, webhook status updates, and WHATSAPP_DRY_RUN simulation)*

Integrate the official Meta WhatsApp Cloud API.

Features:
- Create Meta Developer application.
- Configure WhatsApp product.
- Set up WhatsApp test number.
- Configure recipient test number.
- Obtain Phone Number ID.
- Configure permanent or appropriately managed access credentials.
- Create WhatsApp messaging API endpoint.
- Send test WhatsApp messages.
- Handle API responses.
- Handle API errors.

Technologies:
- Meta for Developers
- WhatsApp Business Platform
- WhatsApp Cloud API
- Node.js
- Express.js

## PHASE 6: Automatic WhatsApp Message Scheduling

*Status: Completed*

Develop the automatic message scheduling engine.

Features:
- Create scheduled message.
- Store scheduled message in MongoDB.
- Check scheduled date and time.
- Execute background scheduling jobs.
- Send WhatsApp messages automatically.
- Update message status.
- Prevent duplicate message sending.
- Handle failed message attempts.
- Implement retry handling.
- Cancel pending messages.
- Maintain message history.

Expected message statuses:

- PENDING
- PROCESSING
- SENT
- DELIVERED
- READ
- FAILED
- CANCELLED

The backend must remain online to execute scheduled jobs.

## PHASE 7: Mobile App and Backend Integration

*Status: Completed*

Connect the existing React Native application with the Node.js backend.

Features:
- Connect mobile app to backend APIs.
- Schedule WhatsApp messages from mobile.
- Retrieve scheduled messages.
- Edit scheduled messages.
- Cancel scheduled messages.
- Display message status.
- Display message history.
- Synchronize application data.

Technologies:
- React Native
- Node.js
- Express.js
- REST API
- MongoDB

## PHASE 8: User Authentication and Security

*Status: Completed*

Implement user account management.

Features:
- User registration.
- User login.
- Password hashing.
- JWT authentication.
- Protected API routes.
- User-specific alarm records.
- User-specific message records.
- Input validation.
- API security.
- Secure credential management.

## PHASE 9: Testing and Error Handling

*Status: Completed (automated backend unit/API tests and Expo bundle verification)*

Perform complete application testing.

Testing areas:
- Alarm creation and deletion.
- Alarm editing.
- Date and time selection.
- Recurring alarms.
- Notification delivery.
- Backend API testing.
- MongoDB connection.
- WhatsApp API integration.
- Scheduled message execution.
- Duplicate message prevention.
- Failed message handling.
- Application restart handling.
- Security testing.

## PHASE 10: Deployment and Documentation

*Status: Pending*

Prepare the application for final-year project submission and public release.

Features:
- Deploy Node.js backend.
- Configure production MongoDB.
- Configure production WhatsApp API credentials.
- Configure environment variables.
- Test production APIs.
- Generate Android application build.
- Prepare Google Play Store release.
- Create project report.
- Prepare system architecture diagrams.
- Prepare database diagrams.
- Prepare API documentation.
- Prepare presentation and viva questions.

---

# 7. Project Folder Structure

text
AlarmApp/
│
├── backend/
│   ├── node_modules/
│   ├── server.js
│   ├── package.json
│   ├── .env
│   ├── .gitignore
│   │
│   ├── config/
│   │   └── database.js
│   │
│   ├── routes/
│   │   ├── alarmRoutes.js
│   │   ├── messageRoutes.js
│   │   └── userRoutes.js
│   │
│   ├── controllers/
│   │   ├── alarmController.js
│   │   ├── messageController.js
│   │   └── userController.js
│   │
│   ├── services/
│   │   └── whatsappService.js
│   │
│   ├── scheduler/
│   │   └── messageScheduler.js
│   │
│   ├── utils/
│   │   ├── crypto.js
│   │   └── validation.js
│   │
│   ├── tests/
│   │   └── backend.test.js
│   │
│   └── middleware/
│       └── authMiddleware.js
│
├── context/
│   ├── AlarmContext.js
│   └── AuthContext.js
│
├── screens/
│   ├── HomeScreen.js
│   ├── CreateAlarmScreen.js
│   ├── MessagesScreen.js
│   ├── AuthScreen.js
│   └── SettingsScreen.js
│
├── utils/
│   ├── api.js
│   └── notification.js
│
├── App.js
├── app.json
├── package.json
└── README.md


Note: Some backend folders and files are planned and will be created in upcoming development phases.

---

# 8. Database Design

### Users Collection

| Field | Description |
|---|---|
| _id | Unique user ID |
| name | User name |
| email | User email |
| password | Hashed password |
| createdAt | Account creation date |

### Alarms Collection

| Field | Description |
|---|---|
| _id | Unique alarm ID |
| userId | Owner of alarm |
| phone | Recipient number |
| message | Alarm message |
| scheduledAt | Scheduled date and time |
| repeatType | Once, daily or weekly |
| selectedDays | Selected weekdays |
| active | Alarm status |

### ScheduledMessages Collection

| Field | Description |
|---|---|
| _id | Unique message ID |
| userId | Owner of message |
| recipient | WhatsApp recipient |
| message | Message content |
| scheduledAt | Scheduled date and time |
| status | Message status |
| messageId | Meta message ID |
| createdAt | Creation date |

### MessageHistory Collection

| Field | Description |
|---|---|
| _id | History ID |
| userId | Owner of message |
| recipient | Recipient number |
| message | Sent message |
| status | Delivery status |
| sentAt | Sending timestamp |
| error | Error details if failed |

---

# 9. Backend Installation and Setup

### Prerequisites

- Node.js installed.
- npm installed.
- MongoDB Atlas account.
- VS Code.
- Android phone or emulator.
- Meta Developer account for WhatsApp integration.

### Step 1: Clone the repository

bash
git clone YOUR_GITHUB_REPOSITORY_URL


### Step 2: Install mobile application dependencies

bash
npm install


### Step 3: Navigate to backend

bash
cd backend


### Step 4: Install backend dependencies

bash
npm install


### Step 5: Configure environment variables

Create a .env file inside the backend folder.

env
PORT=5000

MONGODB_URI=your_mongodb_connection_string

WHATSAPP_PHONE_NUMBER_ID=your_phone_number_id

WHATSAPP_ACCESS_TOKEN=your_access_token

WHATSAPP_VERIFY_TOKEN=your_webhook_verify_token


Never upload .env or expose access tokens in the mobile application or GitHub.

### Step 6: Start backend server

bash
npm run dev


### Step 7: Start mobile application

From the main AlarmApp folder:

bash
npx expo start


---

# 10. Expected Results

After successful completion, the application will allow users to:

1. Create and manage alarms.
2. Schedule reminders for specific dates and times.
3. Create recurring alarms.
4. Schedule WhatsApp messages.
5. Send eligible messages automatically.
6. View message status and history.
7. Manage pending scheduled messages.

WhatsApp delivery depends on Meta API availability, recipient consent, approved templates where required, and applicable WhatsApp Business Platform policies.

---

# 11. Future Scope

- iOS application support.
- Email scheduling.
- SMS reminder integration where permitted.
- Multiple reminder categories.
- Voice-based alarm creation.
- AI-powered reminder suggestions.
- Calendar integration.
- Advanced analytics.
- Multi-user support.
- Cloud synchronization.

---

# 12. Academic Project Information

*Project Name:* Smart Alarm & Automated WhatsApp Messaging System

*Project Type:* B.Tech Computer Science Major Project

*Project Domain:* Mobile Application Development, Full-Stack Development, Cloud Computing and API Integration

*Frontend:* React Native

*Backend:* Node.js and Express.js

*Database:* MongoDB Atlas

*External Integration:* Meta WhatsApp Cloud API

*Project Status:* Development in Progress

---

# 13. Conclusion

The Smart Alarm & Automated WhatsApp Messaging System aims to provide a convenient platform for managing personal reminders and automated communication.

By combining mobile application development, backend technologies, cloud database management, background scheduling and third-party API integration, the project demonstrates practical full-stack software development.

The system is designed to reduce manual effort, improve reminder management and make scheduled communication easier and more efficient.
