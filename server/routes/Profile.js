const express = require("express");
const router = express.Router();

const { auth, isStudent, isInstructor } = require("../middlewares/auth");

const {
  updateProfile,
  deleteAccount,
  getUserDetails,
  getEnrolledCourses,
  updateDisplayPicture,
  getInstructorDashboard,
  getWishlist,
  addToWishlist,
  removeFromWishlist,
} = require("../controllers/Profile");
const { changePassword } = require("../controllers/Auth");

// Profile routes
router.get("/getUserDetails", auth, getUserDetails);
router.put("/updateProfile", auth, updateProfile);
router.put("/updateDisplayPicture", auth, updateDisplayPicture);
router.post("/changepassword", auth, changePassword);
router.delete("/deleteAccount", auth, deleteAccount);
router.delete("/deleteaccount", auth, deleteAccount);
router.get("/getEnrolledCourses", auth, getEnrolledCourses);
router.get("/wishlist", auth, getWishlist);
router.post("/wishlist/add", auth, addToWishlist);
router.post("/wishlist/remove", auth, removeFromWishlist);

// Instructor dashboard
router.get(
  "/instructorDashboard",
  auth,
  isInstructor,
  getInstructorDashboard
);

module.exports = router;
