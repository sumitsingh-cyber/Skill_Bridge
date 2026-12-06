const Profile = require("../models/Profile");
const User = require("../models/User");
const Course = require("../models/Course");
const CourseProgress = require("../models/CourseProgress");
const { uploadImageToCloudinary } = require("../utils/imageUploader");
exports.updateProfile = async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      dateOfBirth = "",
      about = "",
      contactNumber = "",
      gender = "",
    } = req.body;
    const id = req.user?.id;

    if (!id) {
      return res.status(401).json({
        success: false,
        message: "User ID is required",
      });
    }

    const userDetails = await User.findById(id);
    if (!userDetails) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    let userChanged = false;
    if (firstName && firstName !== userDetails.firstName) {
      userDetails.firstName = firstName;
      userChanged = true;
    }
    if (lastName && lastName !== userDetails.lastName) {
      userDetails.lastName = lastName;
      userChanged = true;
    }
    if (userChanged) {
      await userDetails.save();
    }

    let profileDetails = null;
    if (userDetails.additionalDetails) {
      profileDetails = await Profile.findById(userDetails.additionalDetails);
    }

    if (!profileDetails) {
      profileDetails = await Profile.create({
        dateOfBirth: dateOfBirth || null,
        about: about || null,
        contactNumber: contactNumber || null,
        gender: gender || null,
      });
      userDetails.additionalDetails = profileDetails._id;
      await userDetails.save();
    } else {
      if (dateOfBirth !== undefined) profileDetails.dateOfBirth = dateOfBirth;
      if (about !== undefined) profileDetails.about = about;
      if (contactNumber !== undefined) {
        profileDetails.contactNumber =
          contactNumber === "" || contactNumber === null
            ? null
            : Number(contactNumber) || profileDetails.contactNumber;
      }
      if (gender !== undefined) profileDetails.gender = gender;
      await profileDetails.save();
    }

    const updatedUserDetails = await User.findById(id)
      .select("-password -token -resetPasswordExpires")
      .populate("additionalDetails");

    return res.status(200).json({
      success: true,
      message: "Profile Updated Successfully",
      updatedUserDetails,
    });
  } catch (error) {
    console.error("updateProfile error:", error);
    return res.status(500).json({
      success: false,
      message: "Profile is not updated",
      error: error.message,
    });
  }
};


exports.deleteAccount = async (req, res) => {
  try {
    const userId = req.user.id;

    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Delete profile
    if (user.additionalDetails) {
      await Profile.findByIdAndDelete(user.additionalDetails);
    }

    // Remove user from enrolled courses
    if (user.courses && user.courses.length > 0) {
      for (const courseId of user.courses) {
        await Course.findByIdAndUpdate(courseId, {
          $pull: { studentsEnrolled: userId },
        });
      }
    }

    // Delete user
    await User.findByIdAndDelete(userId);

    return res.status(200).json({
      success: true,
      message: "User account deleted successfully",
    });

  } catch (error) {
    console.log("DELETE ACCOUNT ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "User cannot be deleted successfully",
    });
  }
};


exports.getUserDetails = async (req, res) => {
  try {
    const id = req.user.id;

    const userDetails = await User.findById(id)
      .select("-password -token -resetPasswordExpires")
      .populate("additionalDetails")
      .exec();

    if (!userDetails) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "User Data Fetched successfully",
      data: userDetails,
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "User data not fetched",
      error: error.message
    });
  }
};

const formatDuration = (totalSeconds) => {
  if (!totalSeconds || totalSeconds <= 0) return "Self-Paced";
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
};

// get Enrolled Courses
exports.getEnrolledCourses = async (req, res) => {
  try {
    const userId = req.user.id;

    const courses = await Course.find({
      studentsEnrolled: userId,
    })
      .populate("instructor", "firstName lastName email Image")
      .populate({
        path: "courseContent",
        model: "Section",
        populate: {
          path: "subSection",
          model: "SubSection",
        },
      })
      .lean();

    const progressDocs = await CourseProgress.find({ userId }).lean();
    const progressByCourse = new Map(
      progressDocs.map((p) => [String(p.courseID), p.completedVideos || []])
    );

    const enrichedCourses = courses.map((course) => {
      let totalSeconds = 0;
      let totalSubsections = 0;

      for (const section of course.courseContent || []) {
        for (const sub of section.subSection || []) {
          totalSubsections += 1;
          const dur = parseFloat(sub.timeDuration);
          if (!Number.isNaN(dur) && dur > 0) {
            totalSeconds += dur;
          }
        }
      }

      const completedVideos = progressByCourse.get(String(course._id)) || [];
      const progressPercentage =
        totalSubsections === 0
          ? 0
          : Math.min(
              100,
              Math.round((completedVideos.length / totalSubsections) * 10000) / 100
            );

      return {
        ...course,
        totalDuration: formatDuration(totalSeconds),
        progressPercentage,
      };
    });

    return res.status(200).json({
      success: true,
      data: enrichedCourses,
    });
  } catch (error) {
    console.error("❌ getEnrolledCourses error:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};



// Update Display Picture
exports.updateDisplayPicture = async (req, res) => {
  try {
    const displayPicture = req.files?.displayPicture || req.files?.thumbnailImage || req.files?.image;
    const userId = req.user.id;

    if (!displayPicture) {
      return res.status(400).json({
        success: false,
        message: "Display Picture file is required",
      });
    }

    const allowedImageTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"];
    if (displayPicture.mimetype && !allowedImageTypes.includes(displayPicture.mimetype.toLowerCase())) {
      return res.status(400).json({
        success: false,
        message: "Only JPEG, PNG, WEBP, and GIF images are allowed",
      });
    }

    if (displayPicture.size > 5 * 1024 * 1024) {
      return res.status(400).json({
        success: false,
        message: "Profile image must be 5 MB or smaller",
      });
    }

    const image = await uploadImageToCloudinary(
      displayPicture,
      process.env.FOLDER_NAME,
      1000,
      1000
    );

    const updatedProfile = await User.findByIdAndUpdate(
      userId,
      { Image: image.secure_url },
      { new: true }
    )
      .select("-password -token -resetPasswordExpires")
      .populate("additionalDetails");

    return res.status(200).json({
      success: true,
      message: "Display picture updated successfully",
      data: updatedProfile,
    });
  } catch (error) {
    console.error("UPDATE DISPLAY PICTURE ERROR:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Unable to update display picture",
    });
  }
};

// Wishlist management
exports.getWishlist = async (req, res) => {
  try {
    const user = await User.findById(req.user.id)
      .select("wishlist")
      .populate({
        path: "wishlist",
        match: { status: "Published" },
        populate: [
          { path: "instructor", select: "firstName lastName Image" },
          { path: "ratingAndReviews" },
        ],
      })
      .lean();

    return res.status(200).json({
      success: true,
      data: user?.wishlist || [],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to fetch wishlist",
    });
  }
};

exports.addToWishlist = async (req, res) => {
  try {
    const { courseId } = req.body;
    if (!courseId) {
      return res.status(400).json({ success: false, message: "Course ID is required" });
    }
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ success: false, message: "Course not found" });
    }
    const user = await User.findByIdAndUpdate(
      req.user.id,
      { $addToSet: { wishlist: courseId } },
      { new: true }
    ).select("wishlist");

    return res.status(200).json({
      success: true,
      message: "Course added to wishlist",
      data: user.wishlist,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to add course to wishlist",
    });
  }
};

exports.removeFromWishlist = async (req, res) => {
  try {
    const { courseId } = req.body;
    if (!courseId) {
      return res.status(400).json({ success: false, message: "Course ID is required" });
    }
    const user = await User.findByIdAndUpdate(
      req.user.id,
      { $pull: { wishlist: courseId } },
      { new: true }
    ).select("wishlist");

    return res.status(200).json({
      success: true,
      message: "Course removed from wishlist",
      data: user.wishlist,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to remove course from wishlist",
    });
  }
};



exports.getInstructorDashboard = async (req, res) => {
  try {
    const instructorId = req.user.id

    const courses = await Course.find({ instructor: instructorId })

    const totalCourses = courses.length

    const totalStudents = courses.reduce(
      (acc, course) => acc + (course.studentsEnrolled?.length || 0),
      0
    )

    const totalEarnings = courses.reduce(
      (acc, course) =>
        acc + (course.studentsEnrolled?.length || 0) * course.price,
      0
    )

    return res.status(200).json({
      success: true,
      data: {
        totalCourses,
        totalStudents,
        totalEarnings,
        courses,
      },
    })
  } catch (error) {
    console.error("INSTRUCTOR DASHBOARD ERROR:", error)
    return res.status(500).json({
      success: false,
      message: "Failed to load instructor dashboard",
    })
  }
}
