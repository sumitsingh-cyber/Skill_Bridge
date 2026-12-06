import React from "react";
import { FooterLink2 } from "../../data/footer-links";
import { Link } from "react-router-dom";

// Images
import Logo from "../../assets/Logo/logonav.png";

// Icons
import { FaFacebook, FaGoogle, FaTwitter, FaYoutube } from "react-icons/fa";

const BottomFooter = ["Privacy Policy", "Cookie Policy", "Terms"];
const Resources = [
  "Articles",
  "Blog",
  "Chart Sheet",
  "Code challenges",
  "Docs",
  "Projects",
  "Videos",
  "Workspaces",
];
const Plans = ["Paid memberships", "For students", "Business solutions"];
const Community = ["Forums", "Chapters", "Events"];

const linkClass =
  "text-sm text-gray-400 transition-all duration-200 hover:text-yellow-400 hover:translate-x-1 inline-block";

const Footer = () => {
  return (
    <footer className="bg-gray-900 border-t border-gray-800 text-gray-400">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 border-b border-gray-800 pb-12">
          {/* ================= SECTION 1 ================= */}
          <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-8 lg:border-r lg:border-gray-800 lg:pr-8">
            {/* Company */}
            <div className="col-span-2 sm:col-span-1 flex flex-col gap-3">
              <Link to="/" className="inline-block w-fit">
                <img
                  src={Logo}
                  alt="SkillBridge"
                  className="h-8 w-auto object-contain"
                />
              </Link>

              <p className="text-xs text-gray-400 leading-relaxed mt-1">
                Empowering learners with industry-ready skills and hands-on courses.
              </p>

              <h2 className="text-gray-100 font-semibold text-sm tracking-wide uppercase mt-3">
                Company
              </h2>

              <div className="flex flex-col gap-2">
                {["About", "Careers", "Affiliates"].map((ele, i) => (
                  <Link key={i} to={`/${ele.toLowerCase()}`} className={linkClass}>
                    {ele}
                  </Link>
                ))}
              </div>

              {/* Social Icons */}
              <div className="flex items-center gap-3 pt-2">
                {[
                  { Icon: FaFacebook, label: "Facebook" },
                  { Icon: FaGoogle, label: "Google" },
                  { Icon: FaTwitter, label: "Twitter" },
                  { Icon: FaYoutube, label: "YouTube" },
                ].map(({ Icon, label }, i) => (
                  <a
                    key={i}
                    href="#footer"
                    aria-label={label}
                    onClick={(e) => e.preventDefault()}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-800/80 border border-gray-700/70 text-gray-300 transition-all duration-200 hover:border-yellow-400/60 hover:text-yellow-400 hover:-translate-y-0.5"
                  >
                    <Icon size={14} />
                  </a>
                ))}
              </div>
            </div>

            {/* Resources + Support */}
            <div className="flex flex-col">
              <h2 className="text-gray-100 font-semibold text-sm tracking-wide uppercase">
                Resources
              </h2>

              <div className="flex flex-col gap-2 mt-3">
                {Resources.map((ele, index) => (
                  <Link
                    key={index}
                    to={`/${ele.split(" ").join("-").toLowerCase()}`}
                    className={linkClass}
                  >
                    {ele}
                  </Link>
                ))}
              </div>

              <h2 className="text-gray-100 font-semibold text-sm tracking-wide uppercase mt-7">
                Support
              </h2>

              <div className="mt-3">
                <Link to="/contact" className={linkClass}>
                  Help Center
                </Link>
              </div>
            </div>

            {/* Plans + Community */}
            <div className="flex flex-col">
              <h2 className="text-gray-100 font-semibold text-sm tracking-wide uppercase">
                Plans
              </h2>

              <div className="flex flex-col gap-2 mt-3">
                {Plans.map((ele, index) => (
                  <Link
                    key={index}
                    to={`/${ele.split(" ").join("-").toLowerCase()}`}
                    className={linkClass}
                  >
                    {ele}
                  </Link>
                ))}
              </div>

              <h2 className="text-gray-100 font-semibold text-sm tracking-wide uppercase mt-7">
                Community
              </h2>

              <div className="flex flex-col gap-2 mt-3">
                {Community.map((ele, index) => (
                  <Link
                    key={index}
                    to={`/${ele.split(" ").join("-").toLowerCase()}`}
                    className={linkClass}
                  >
                    {ele}
                  </Link>
                ))}
              </div>
            </div>
          </div>

          {/* ================= SECTION 2 ================= */}
          <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-8 lg:pl-4">
            {FooterLink2.map((ele, i) => (
              <div key={i} className="flex flex-col">
                <h2 className="text-gray-100 font-semibold text-sm tracking-wide uppercase">
                  {ele.title}
                </h2>

                <div className="flex flex-col gap-2 mt-3">
                  {ele.links
                    .filter((link) => link.title && link.title !== "-")
                    .map((link, index) => (
                      <Link key={index} to={link.link} className={linkClass}>
                        {link.title}
                      </Link>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ================= BOTTOM ================= */}
        <div className="pt-8 flex flex-col sm:flex-row gap-4 items-center justify-between text-xs sm:text-sm text-gray-400">
          <div className="flex flex-wrap items-center justify-center">
            {BottomFooter.map((ele, i) => (
              <Link
                key={i}
                to={`/${ele.split(" ").join("-").toLowerCase()}`}
                className={`px-3 transition-colors duration-200 hover:text-yellow-400 ${
                  BottomFooter.length - 1 === i
                    ? ""
                    : "border-r border-gray-800"
                }`}
              >
                {ele}
              </Link>
            ))}
          </div>

          <div className="text-center text-gray-400">
            Made with <span className="text-red-400">❤️</span> Sumit © 2026{" "}
            <span className="text-gray-200 font-medium">SkillBridge</span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
