import { toast } from "react-hot-toast";
import { studentEndpoints } from "../apis";
import { apiConnector } from "../apiconnector";
import { setPaymentLoading } from "../../slices/courseSlice";
import { resetCart } from "../../slices/cartSlice";

const {
  COURSE_PAYMENT_API,
  COURSE_VERIFY_API,
  SEND_PAYMENT_SUCCESS_EMAIL_API,
} = studentEndpoints;

function loadScript(src) {
  return new Promise((resolve) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = src;

    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

let isCheckoutInProgress = false;

export async function buyCourse(token, courses, userDetails, navigate, dispatch) {
  if (isCheckoutInProgress) {
    return;
  }
  isCheckoutInProgress = true;
  const toastId = toast.loading("Initiating payment...");

  try {
    const res = await loadScript("https://checkout.razorpay.com/v1/checkout.js");
    if (!res) {
      toast.error("Razorpay SDK failed to load. Please check your connection.");
      return;
    }

    const courseIds = Array.isArray(courses) ? courses : [courses];

    const orderResponse = await apiConnector(
      "POST",
      COURSE_PAYMENT_API,
      { courses: courseIds },
      { Authorization: `Bearer ${token}` }
    );

    if (!orderResponse?.data?.success) {
      throw new Error(orderResponse?.data?.message || "Could not initiate payment");
    }

    if (orderResponse.data.isFreeCourse) {
      toast.success("Successfully enrolled in free course!");
      dispatch(resetCart());
      navigate("/dashboard/enrolled-courses");
      return;
    }

    const rzpKey = orderResponse.data.keyId || import.meta.env.VITE_RAZORPAY_KEY_ID || import.meta.env.VITE_RAZORPAY_KEY;
    if (!rzpKey) {
      throw new Error("Payment gateway key is not configured.");
    }

    const order = orderResponse.data.message;

    const options = {
      key: rzpKey,
      currency: order.currency,
      amount: order.amount,
      order_id: order.id,
      name: "SkillBridge",
      description: "Thank You for Purchasing the Course",
      prefill: {
        name: `${userDetails?.firstName || ""} ${userDetails?.lastName || ""}`.trim(),
        email: userDetails?.email || "",
      },
      handler: async (response) => {
        const verified = await verifyPayment(
          {
            ...response,
            courses: courseIds,
          },
          token,
          navigate,
          dispatch
        );
        if (verified) {
          sendPaymentSuccessEmail(response, order.amount, token);
        }
      },
      modal: {
        ondismiss: () => {
          toast("Payment cancelled");
        },
      },
    };

    const paymentObject = new window.Razorpay(options);
    paymentObject.on("payment.failed", function (response) {
      toast.error(
        response?.error?.description || "Payment failed. Please try again."
      );
    });
    paymentObject.open();
  } catch (error) {
    toast.error(
      error?.response?.data?.message || error?.message || "Payment failed"
    );
  } finally {
    toast.dismiss(toastId);
    isCheckoutInProgress = false;
  }
}

async function sendPaymentSuccessEmail(response, amount, token) {
  try {
    await apiConnector(
      "POST",
      SEND_PAYMENT_SUCCESS_EMAIL_API,
      {
        orderId: response.razorpay_order_id,
        paymentId: response.razorpay_payment_id,
        amount,
      },
      { Authorization: `Bearer ${token}` }
    );
  } catch (error) {
    console.error("PAYMENT SUCCESS EMAIL ERROR:", error?.message || error);
  }
}

async function verifyPayment(bodyData, token, navigate, dispatch) {
  const toastId = toast.loading("Verifying Payment...");
  dispatch(setPaymentLoading(true));
  let verified = false;
  try {
    const response = await apiConnector("POST", COURSE_VERIFY_API, bodyData, {
      Authorization: `Bearer ${token}`,
    });

    if (!response?.data?.success) {
      throw new Error(response?.data?.message || "Verification failed");
    }

    toast.success("Payment successful! You are enrolled in the course.");
    dispatch(resetCart());
    navigate("/dashboard/enrolled-courses");
    verified = true;
  } catch (error) {
    toast.error(
      error?.response?.data?.message || "Could not verify payment"
    );
  } finally {
    toast.dismiss(toastId);
    dispatch(setPaymentLoading(false));
  }
  return verified;
}
