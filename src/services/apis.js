const BASE_URL = import.meta.env.VITE_API_URL || "/api/v1";


// AUTH ENDPOINTS
export const endpoints = {
  SENDOTP_API: BASE_URL + "/auth/sendotp",
  SIGNUP_API: BASE_URL + "/auth/signup",
  LOGIN_API: BASE_URL + "/auth/login",
  LOGOUT_API: BASE_URL + "/auth/logout",
  RESETPASSTOKEN_API: BASE_URL + "/auth/reset-password-token",
  RESETPASSWORD_API: BASE_URL + "/auth/reset-password",
}


// PROFILE ENDPOINTS
export const profileEndpoints = {
  GET_USER_DETAILS_API: BASE_URL + "/profile/getUserDetails",
  GET_USER_ENROLLED_COURSES_API: BASE_URL + "/profile/getEnrolledCourses",
  GET_INSTRUCTOR_DATA_API: BASE_URL + "/profile/instructorDashboard",
}

// STUDENTS ENDPOINTS
export const studentEndpoints = {
  COURSE_PAYMENT_API: BASE_URL + "/payment/capturePayment",
  COURSE_VERIFY_API: BASE_URL + "/payment/verifyPayment",
  SEND_PAYMENT_SUCCESS_EMAIL_API: BASE_URL + "/payment/sendPaymentSuccessEmail",
  GET_PURCHASE_HISTORY_API: BASE_URL + "/payment/history",
}

// COURSE ENDPOINTS
export const courseEndpoints = {
  GET_ALL_COURSE_API: BASE_URL + "/course/showAllCourses",
  COURSE_DETAILS_API: BASE_URL + "/course/getCourseDetails",
  EDIT_COURSE_API: BASE_URL + "/course/editCourse",
  COURSE_CATEGORIES_API: BASE_URL + "/course/showAllCategories",
  CREATE_COURSE_API: BASE_URL + "/course/createCourse",
  CREATE_SECTION_API: BASE_URL + "/course/addSection",
  CREATE_SUBSECTION_API: BASE_URL + "/course/addSubSection",
  UPDATE_SECTION_API: BASE_URL + "/course/updateSection",
  UPDATE_SUBSECTION_API: BASE_URL + "/course/updateSubSection",
  GET_ALL_INSTRUCTOR_COURSES_API: BASE_URL + "/course/getInstructorCourses",
  DELETE_SECTION_API: BASE_URL + "/course/deleteSection",
  DELETE_SUBSECTION_API: BASE_URL + "/course/deleteSubSection",
  DELETE_COURSE_API: BASE_URL + "/course/deleteCourse",
  GET_FULL_COURSE_DETAILS_AUTHENTICATED:
    BASE_URL + "/course/getFullCourseDetails",
  LECTURE_COMPLETION_API: BASE_URL + "/course/updateCourseProgress",
  CREATE_RATING_API: BASE_URL + "/course/createRating",
}

// RATINGS AND REVIEWS
export const ratingsEndpoints = {
  REVIEWS_DETAILS_API: BASE_URL + "/course/getReviews",
}

// CATAGORIES API
export const categories = {
  CATEGORIES_API: BASE_URL + "/course/showAllCategories",
}

// CATALOG PAGE DATA
export const catalogData = {
  CATALOGPAGEDATA_API: BASE_URL + "/course/getCategoryPageDetails",
}
// CONTACT-US API
export const contactusEndpoint = {
  CONTACT_US_API: BASE_URL + "/reach/contact",
}

// SETTINGS PAGE API
export const settingsEndpoints = {
  UPDATE_DISPLAY_PICTURE_API: BASE_URL + "/profile/updateDisplayPicture",
  UPDATE_PROFILE_API: BASE_URL + "/profile/updateProfile",
  CHANGE_PASSWORD_API: BASE_URL + "/auth/changepassword",
  DELETE_PROFILE_API: BASE_URL + "/profile/deleteAccount",
}

// ADMIN ENDPOINTS
export const adminEndpoints = {
  GET_ADMIN_DASHBOARD_API: BASE_URL + "/admin/dashboard",
  GET_ALL_USERS_API: BASE_URL + "/admin/users",
  UPDATE_USER_ROLE_API: BASE_URL + "/admin/user-role",
  DELETE_USER_API: BASE_URL + "/admin/user",
  GET_ALL_COURSES_API: BASE_URL + "/admin/courses",
  UPDATE_COURSE_STATUS_API: BASE_URL + "/admin/course-status",
  CREATE_CATEGORY_API: BASE_URL + "/course/createCategory",
  DELETE_CATEGORY_API: BASE_URL + "/admin/category",
}

// AI AGENT ENDPOINTS
export const aiEndpoints = {
  CHAT_API: BASE_URL + "/ai/chat",
  CONFIRM_API: BASE_URL + "/ai/confirm",
  CONVERSATIONS_API: BASE_URL + "/ai/conversations",
  PLANS_API: BASE_URL + "/ai/plans",
}

// ADAPTIVE LEARNING & ROADMAP ENDPOINTS
export const learningEndpoints = {
  CAREERS_API: BASE_URL + "/learning/careers",
  ROADMAP_API: BASE_URL + "/learning/roadmap",
  ASSESSMENT_API: BASE_URL + "/learning/assessment",
}

// RAG ENDPOINTS
export const ragEndpoints = {
  INGEST_API: BASE_URL + "/rag/ingest",
  SYNC_API: BASE_URL + "/rag/sync",
  DOCUMENTS_API: BASE_URL + "/rag/documents",
  QUERY_API: BASE_URL + "/rag/query",
}

// ANALYTICS & OBSERVABILITY ENDPOINTS
export const analyticsEndpoints = {
  INSTRUCTOR_ANALYTICS_API: BASE_URL + "/analytics/instructor",
  INSTRUCTOR_ANALYTICS_ASK_API: BASE_URL + "/analytics/instructor/ask",
  OBSERVABILITY_METRICS_API: BASE_URL + "/observability/metrics",
}
