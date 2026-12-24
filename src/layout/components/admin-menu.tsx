"use client";

import {
  Box,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
} from "@mui/material";
import Image from "next/image";
import Link from "next/link";
import { ReactNode } from "react";
import digikala from "../assets/digikala.jpeg";
import snapp from "../assets/snapp.jpg";
import basalaam from "../assets/basalaam.png";
import { AccountBalanceRounded, AssessmentRounded, Category, Inventory2Rounded, LocalShippingRounded, SchoolRounded, SupportAgentRounded } from "@mui/icons-material";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import { isAdminFeatureEnabled, type AdminFeature } from "@/config/admin-features";
import { usePathname } from "next/navigation";
import DeveloperMenu from "./developer-menu";
import { isDeveloperMenuHref } from "./developer-menu-data";

type MenuItem = {
  title: string;
  href: string;
  icon: ReactNode;
  feature?: AdminFeature;
};

const allMenu: MenuItem[] = [
  {
    title: "داشبورد",
    href: "/admin",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          d="M2.75 2a.75.75 0 0 0-1.5 0v10.057c0 2.309 0 4.118.19 5.53c.194 1.444.6 2.584 1.494 3.479c.895.895 2.035 1.3 3.48 1.494c1.411.19 3.22.19 5.529.19H22a.75.75 0 0 0 0-1.5H12c-2.378 0-4.086-.002-5.386-.176c-1.279-.172-2.05-.5-2.62-1.069c-.569-.57-.896-1.34-1.068-2.619c-.174-1.3-.176-3.008-.176-5.386z"
          opacity="0.5"
        />
        <path
          fill="currentColor"
          d="M6.587 6.534a.75.75 0 1 0-1.174.932l3.133 3.946c.226.284.418.527.59.714c.177.196.373.379.62.51a2.25 2.25 0 0 0 2.033.045c.252-.121.456-.296.642-.483c.179-.18.382-.414.62-.688l.016-.018c.258-.298.428-.493.566-.633c.136-.136.199-.174.227-.187a.75.75 0 0 1 .678.014c.028.015.088.056.218.198c.133.145.294.347.539.656l3.118 3.926a.75.75 0 1 0 1.174-.932l-3.133-3.946c-.226-.284-.418-.527-.589-.714a2.3 2.3 0 0 0-.62-.51a2.25 2.25 0 0 0-2.034-.045a2.4 2.4 0 0 0-.642.483c-.178.18-.381.414-.62.688l-.015.018c-.259.298-.428.493-.567.633c-.136.136-.198.174-.227.188a.75.75 0 0 1-.678-.015a1 1 0 0 1-.218-.198a14 14 0 0 1-.538-.656z"
        />
      </svg>
    ),
  },
  {
    title: "سلامت مارکت‌پلیس‌ها",
    href: "/admin/marketplace-health",
    feature: "marketplaceHealth",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          d="M12 2.25c.41 0 .82.117 1.177.35l6.75 4.41c.61.398.973 1.076.973 1.805v6.37c0 .73-.364 1.407-.973 1.805l-6.75 4.41a2.15 2.15 0 0 1-2.354 0l-6.75-4.41a2.15 2.15 0 0 1-.973-1.805v-6.37c0-.73.364-1.407.973-1.805l6.75-4.41A2.15 2.15 0 0 1 12 2.25"
          opacity="0.35"
        />
        <path
          fill="currentColor"
          d="M16.67 9.53a.75.75 0 0 0-1.06-1.06l-4.49 4.49l-1.73-1.73a.75.75 0 1 0-1.06 1.06l2.26 2.26c.293.293.767.293 1.06 0z"
        />
      </svg>
    ),
  },
  {
    title: "مقایسه موجودی",
    href: "/admin/inventory-comparison",
    feature: "inventoryComparison",
    icon: <Inventory2Rounded />,
  },
  {
    title: "آموزش پنل",
    href: "/admin/help",
    feature: "help",
    icon: <SchoolRounded />,
  },
  {
    title: "کاربران",
    href: "/admin/users",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          d="M15.5 7.5a3.5 3.5 0 1 1-7 0a3.5 3.5 0 0 1 7 0"
        />
        <path
          fill="currentColor"
          d="M19.5 7.5a2.5 2.5 0 1 1-5 0a2.5 2.5 0 0 1 5 0m-15 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 0 0-5 0"
          opacity="0.4"
        />
        <path
          fill="currentColor"
          d="M18 16.5c0 1.933-2.686 3.5-6 3.5s-6-1.567-6-3.5S8.686 13 12 13s6 1.567 6 3.5"
        />
        <path
          fill="currentColor"
          d="M22 16.5c0 1.38-1.79 2.5-4 2.5s-4-1.12-4-2.5s1.79-2.5 4-2.5s4 1.12 4 2.5m-20 0C2 17.88 3.79 19 6 19s4-1.12 4-2.5S8.21 14 6 14s-4 1.12-4 2.5"
          opacity="0.4"
        />
      </svg>
    ),
  },
  {
    title: "تیکت‌های پشتیبانی",
    href: "/admin/support",
    icon: <SupportAgentRounded />,
  },
  {
    title: "محصولات",
    href: "/admin/catalog/products",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          d="M8.422 20.618C10.178 21.54 11.056 22 12 22V12L2.638 7.073l-.04.067C2 8.154 2 9.417 2 11.942v.117c0 2.524 0 3.787.597 4.801c.598 1.015 1.674 1.58 3.825 2.709z"
        />
        <path
          fill="currentColor"
          d="m17.577 4.432l-2-1.05C13.822 2.461 12.944 2 12 2c-.945 0-1.822.46-3.578 1.382l-2 1.05C4.318 5.536 3.242 6.1 2.638 7.072L12 12l9.362-4.927c-.606-.973-1.68-1.537-3.785-2.641"
          opacity="0.7"
        />
        <path
          fill="currentColor"
          d="m21.403 7.14l-.041-.067L12 12v10c.944 0 1.822-.46 3.578-1.382l2-1.05c2.151-1.129 3.227-1.693 3.825-2.708c.597-1.014.597-2.277.597-4.8v-.117c0-2.525 0-3.788-.597-4.802"
          opacity="0.5"
        />
      </svg>
    ),
  },
  {
    title: "انواع محصول",
    href: "/admin/catalog/product-types",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          d="M4.979 9.685C2.993 8.891 2 8.494 2 8s.993-.89 2.979-1.685l2.808-1.123C9.773 4.397 10.767 4 12 4s2.227.397 4.213 1.192l2.808 1.123C21.007 7.109 22 7.506 22 8s-.993.89-2.979 1.685l-2.808 1.124C14.227 11.603 13.233 12 12 12s-2.227-.397-4.213-1.191z"
        />
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M2 8c0 .494.993.89 2.979 1.685l2.808 1.124C9.773 11.603 10.767 12 12 12s2.227-.397 4.213-1.191l2.808-1.124C21.007 8.891 22 8.494 22 8s-.993-.89-2.979-1.685l-2.808-1.123C14.227 4.397 13.233 4 12 4s-2.227.397-4.213 1.192L4.98 6.315C2.993 7.109 2 7.506 2 8"
          clipRule="evenodd"
        />
        <path
          fill="currentColor"
          d="m5.766 10l-.787.315C2.993 11.109 2 11.507 2 12s.993.89 2.979 1.685l2.808 1.124C9.773 15.603 10.767 16 12 16s2.227-.397 4.213-1.191l2.808-1.124C21.007 12.891 22 12.493 22 12s-.993-.89-2.979-1.685L18.234 10l-2.021.809C14.227 11.603 13.233 12 12 12s-2.227-.397-4.213-1.191z"
          opacity="0.7"
        />
        <path
          fill="currentColor"
          d="m5.766 14l-.787.315C2.993 15.109 2 15.507 2 16s.993.89 2.979 1.685l2.808 1.124C9.773 19.603 10.767 20 12 20s2.227-.397 4.213-1.192l2.808-1.123C21.007 16.891 22 16.494 22 16c0-.493-.993-.89-2.979-1.685L18.234 14l-2.021.809C14.227 15.603 13.233 16 12 16s-2.227-.397-4.213-1.191z"
          opacity="0.4"
        />
      </svg>
    ),
  },
  {
    title: "تنوع محصول",
    href: "/admin/catalog/variants",
    icon: <Category />,
  },
  {
    title: "دسته‌بندی‌ها",
    href: "/admin/catalog/categories",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M2 6.634a4.634 4.634 0 1 1 9.268 0a4.634 4.634 0 0 1-9.268 0"
          clipRule="evenodd"
        />
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M12.732 17.366a4.634 4.634 0 1 1 9.269 0a4.634 4.634 0 0 1-9.269 0"
          clipRule="evenodd"
          opacity="0.5"
        />
        <path
          fill="currentColor"
          d="M2 17.5c0-2.121 0-3.182.659-3.841S4.379 13 6.5 13s3.182 0 3.841.659S11 15.379 11 17.5s0 3.182-.659 3.841S8.621 22 6.5 22s-3.182 0-3.841-.659S2 19.621 2 17.5"
        />
        <path
          fill="currentColor"
          d="M13 6.5c0-2.121 0-3.182.659-3.841S15.379 2 17.5 2s3.182 0 3.841.659S22 4.379 22 6.5s0 3.182-.659 3.841S19.621 11 17.5 11s-3.182 0-3.841-.659S13 8.621 13 6.5"
          opacity="0.5"
        />
      </svg>
    ),
  },
  {
    title: "سفارش‌ها و فاکتورها",
    href: "/admin/orders",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M20.25 2.77a.76.76 0 0 1-.75.768h-15a.76.76 0 0 1-.75-.769A.76.76 0 0 1 4.5 2h15a.76.76 0 0 1 .75.77m0 18.46a.76.76 0 0 1-.75.77h-15a.76.76 0 0 1-.75-.77a.76.76 0 0 1 .75-.768h15a.76.76 0 0 1 .75.769"
          clipRule="evenodd"
          opacity="0.5"
        />
        <path
          fill="currentColor"
          d="M16 5.846c2.828 0 4.243 0 5.121.901C22 7.65 22 9.1 22 12s0 4.352-.879 5.253c-.878.9-2.293.9-5.121.9H8c-2.828 0-4.243 0-5.121-.9C2 16.352 2 14.9 2 12s0-4.351.879-5.253c.878-.9 2.293-.9 5.121-.9z"
        />
      </svg>
    ),
  },
  {
    title: "دیجی‌کالا",
    href: "/admin/digikala",
    feature: "digikala",
    icon: (
      <Box
        component={Image}
        src={digikala}
        width={20}
        height={20}
        alt="digikala"
        sx={{ borderRadius: 0.6 }}
      />
    ),
  },
  {
    title: "اسنپ‌شاپ",
    href: "/admin/snapp",
    feature: "snapp",
    icon: (
      <Box
        component={Image}
        src={snapp}
        width={20}
        height={20}
        alt="snapp"
        sx={{ borderRadius: 0.6 }}
      />
    ),
  },
  {
    title: "باسلام",
    href: "/admin/basalaam",
    feature: "basalaam",
    icon: (
      <Box
        component={Image}
        src={basalaam}
        width={20}
        height={20}
        alt="basalaam"
        sx={{ borderRadius: 0.6 }}
      />
    ),
  },
  {
    title: "حسابداری هلو",
    href: "/admin/holoo",
    feature: "holoo",
    icon: <AccountBalanceRounded />,
  },
  {
    title: "مدیریت تاپین",
    href: "/admin/tapin",
    icon: <LocalShippingRounded />,
  },
  {
    title: "گزارش‌های حسابداری",
    href: "/admin/accounting",
    icon: <AssessmentRounded />,
  },
  {
    title: "پیگیری سفارش‌ها",
    href: "/admin/tracking",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={24}
        height={24}
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M12.75 2a.75.75 0 0 0-1.5 0v1.5H6.704c-.658 0-.986 0-1.288.098a2 2 0 0 0-.383.17c-.274.16-.494.404-.933.894c-.85.947-1.276 1.42-1.379 1.974a2 2 0 0 0 0 .728c.103.553.528 1.027 1.379 1.974c.44.49.659.734.933.893q.183.105.383.17c.302.099.63.099 1.288.099h4.546v2H6.5c-1.404 0-2.107 0-2.611.337a2 2 0 0 0-.552.552C3 13.893 3 14.596 3 16s0 2.107.337 2.611a2 2 0 0 0 .552.552c.504.337 1.207.337 2.611.337h4.75v1.75H10a.75.75 0 0 0 0 1.5h4a.75.75 0 0 0 0-1.5h-1.25V19.5h4.546c.658 0 .986 0 1.288-.098q.2-.066.383-.17c.274-.16.494-.404.933-.894c.85-.947 1.276-1.42 1.379-1.974a2 2 0 0 0 0-.728c-.103-.553-.528-1.027-1.379-1.974c-.44-.49-.659-.734-.933-.893a2 2 0 0 0-.383-.17c-.302-.099-.63-.099-1.288-.099H12.75v-2h4.75c1.404 0 2.107 0 2.611-.337a2 2 0 0 0 .552-.552C21 9.107 21 8.404 21 7s0-2.107-.337-2.611a2 2 0 0 0-.552-.552C19.607 3.5 18.904 3.5 17.5 3.5h-4.75z"
          clipRule="evenodd"
        ></path>
      </svg>
    ),
  },
  {
    title: "نظرات خریداران",
    href: "/admin/reviews",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          d="M15.71 6.258L16 5l.29 1.258a.55.55 0 0 0 .451.432l1.254.214l-1.254.214a.55.55 0 0 0-.45.432L16 8.808l-.29-1.258a.55.55 0 0 0-.451-.432l-1.254-.214l1.254-.214a.55.55 0 0 0 .451-.432m-5.71 11l.29-1.258a.55.55 0 0 1 .451-.432l1.254-.214l-1.254-.214a.55.55 0 0 1-.45-.432L10 13.98l-.29 1.258a.55.55 0 0 1-.451.432l-1.254.214l1.254.214a.55.55 0 0 1 .451.432z"
        />
        <path
          fill="currentColor"
          d="M9.004 12.387L8.35 9.464c-.338-1.504-.507-2.256-.048-2.767c.46-.51 1.214-.387 2.721-.143l.108.017c.303.049.454.073.58.14a1 1 0 0 1 .282.221c.085.103.14.238.249.506l.618 1.534c.133.332.199.498.338.617a1 1 0 0 0 .267.175c.152.065.331.065.688.065h2.73c1.401 0 2.102 0 2.333.426c.23.426-.157 1.043-.93 2.275l-1.114 1.816c-.393.641-.59.962-.911 1.155c-.321.193-.706.208-1.479.237c-.27.01-.578.019-.91.027c-.497.013-.745.019-.974-.045a1.6 1.6 0 0 1-.424-.186c-.192-.11-.35-.292-.665-.658l-.78-.914c-.324-.38-.485-.57-.693-.661a1.2 1.2 0 0 0-.306-.09c-.233-.032-.48.032-.973.16c-.332.085-.726.153-1.186.23c-1.63.277-2.445.416-2.89.001c-.444-.414-.308-1.215-.034-2.816c.127-.751.19-1.126.373-1.375c.207-.285.493-.491.82-.595q.135-.043.285-.066c.257-.04.55-.01 1.138.052c.32.034.48.05.623.07a.95.95 0 0 1 .394.13c.233.134.354.304.53.57c.08.12.172.266.286.443"
        />
        <path
          fill="currentColor"
          d="M14.65 5.51c-1.673-.271-2.51-.407-3.305-.047c-.796.36-1.095 1.127-1.695 2.66l-.74 1.904c-.16.409-.24.614-.349.767a1 1 0 0 1-.328.29c-.163.091-.362.127-.76.199l-.678.124c-.774.142-1.16.212-1.36.554s-.109.813.253 1.826l.95 2.68c.316.891.474 1.337.767 1.629c.293.293.74.45 1.63.764l.773.274c1.013.359 1.52.538 1.86.338s.412-.582.56-1.632l.111-.801c.046-.33.08-.468.147-.572a1 1 0 0 1 .301-.302c.11-.073.242-.12.507-.212c.316-.113.474-.17.624-.248q.238-.123.428-.299c.324-.298.493-.712.83-1.54l.287-.71c.338-.827.507-1.24.477-1.654a1.5 1.5 0 0 0-.22-.655c-.217-.343-.577-.532-1.296-.91l-.136-.071c-.134-.07-.2-.105-.256-.151a.4.4 0 0 1-.105-.132c-.034-.073-.045-.16-.066-.334l-.152-1.255c-.062-.515-.092-.773-.213-1c-.159-.3-.43-.513-.763-.627c-.25-.085-.518-.081-.862-.075c-.202.003-.443.011-.735.019"
          opacity="0.5"
        />
      </svg>
    ),
  },
  {
    title: "حمل و نقل",
    href: "/admin/transport",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <g fill="none">
          <path
            fill="currentColor"
            d="M7.506 15.265a.75.75 0 0 0 1.446-.4zm-1.43-7.99l.724-.2zM4.705 5.92l-.2.723zM3.2 4.725a.75.75 0 1 0-.402 1.445zm16.988 11a.75.75 0 1 0-.378-1.451zm-9.991 1.834c.31 1.12-.37 2.303-1.574 2.616L9 21.626c1.977-.513 3.185-2.502 2.643-4.467zm-1.574 2.616c-1.212.315-2.428-.389-2.74-1.519l-1.446.4c.54 1.955 2.594 3.082 4.563 2.57zm-2.74-1.519c-.31-1.12.37-2.303 1.574-2.616l-.377-1.45c-1.977.513-3.186 2.502-2.643 4.467zm1.574-2.616c1.212-.315 2.428.389 2.74 1.519l1.446-.4c-.54-1.955-2.594-3.082-4.563-2.57zm1.494-1.175L6.8 7.075l-1.446.4l2.152 7.79zM4.904 5.197l-1.703-.472l-.402 1.445l1.704.473zM6.8 7.075a2.71 2.71 0 0 0-1.896-1.878l-.4 1.446c.425.118.742.44.85.831zm4.31 11.01l9.079-2.36l-.378-1.451l-9.079 2.36z"
          />
          <path
            stroke="currentColor"
            strokeWidth="1.5"
            d="M9.565 8.73c-.485-1.755-.727-2.633-.315-3.324c.411-.692 1.316-.927 3.126-1.398l1.92-.498c1.81-.47 2.715-.706 3.428-.307c.713.4.956 1.277 1.44 3.033l.515 1.862c.485 1.755.728 2.633.316 3.325c-.412.691-1.317.927-3.127 1.397l-1.92.499c-1.81.47-2.715.705-3.428.306c-.713-.4-.955-1.277-1.44-3.032z"
            opacity="0.5"
          />
        </g>
      </svg>
    ),
  },
  {title:"مدیریت ربات تلگرام",href:"/admin/telegram",icon:<Category />},
  {title:"مرکز مدیریت جشنواره‌ها",href:"/admin/campaigns",icon:<Category />},
  {title:"دستیار فروشگاه",href:"/admin/assistant",icon:<SupportAgentRounded />},
  {title:"بازپرداخت زیبال",href:"/admin/zibal-refunds",icon:<Category />},
  {
    title: "پیشنهادها و تخفیف‌ها",
    href: "/admin/offers",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          d="M4.728 16.137c-1.545-1.546-2.318-2.318-2.605-3.321c-.288-1.003-.042-2.068.45-4.197l.283-1.228c.413-1.792.62-2.688 1.233-3.302s1.51-.82 3.302-1.233l1.228-.284c2.13-.491 3.194-.737 4.197-.45c1.003.288 1.775 1.061 3.32 2.606l1.83 1.83C20.657 9.248 22 10.592 22 12.262c0 1.671-1.344 3.015-4.033 5.704c-2.69 2.69-4.034 4.034-5.705 4.034c-1.67 0-3.015-1.344-5.704-4.033z"
          opacity="0.5"
        />
        <path
          fill="currentColor"
          d="M10.124 7.271a2.017 2.017 0 1 1-2.853 2.852a2.017 2.017 0 0 1 2.853-2.852m8.927 4.78l-6.979 6.98a.75.75 0 1 1-1.06-1.06l6.979-6.98a.75.75 0 1 1 1.06 1.06"
        />
      </svg>
    ),
  },
  {
    title: "گالری رسانه",
    href: "/admin/media",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <g fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M2 13.438C2 9.666 2 7.78 3.172 6.609S6.229 5.438 10 5.438h4c3.771 0 5.657 0 6.828 1.171S22 9.666 22 13.438c0 3.77 0 5.656-1.172 6.828S17.771 21.438 14 21.438h-4c-3.771 0-5.657 0-6.828-1.172S2 17.209 2 13.438Z" />
          <path
            d="M3.988 6c.112-.931.347-1.574.837-2.063C5.765 3 7.279 3 10.307 3h3.211c3.028 0 4.541 0 5.482.937c.49.489.725 1.132.837 2.063"
            opacity="0.5"
          />
          <circle cx="17.5" cy="9.938" r="1.5" opacity="0.5" />
          <path
            strokeLinecap="round"
            d="m2 13.938l1.752-1.533a2.3 2.3 0 0 1 3.14.105l4.29 4.29a2 2 0 0 0 2.564.221l.299-.21a3 3 0 0 1 3.731.226l3.224 2.9"
            opacity="0.5"
          />
        </g>
      </svg>
    ),
  },
  {
    title: "اسلایدها",
    href: "/admin/slide",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          d="M4 4a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h16a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3zM4 5.5h16c.827 0 1.5.673 1.5 1.5v10c0 .827-.673 1.5-1.5 1.5H4A1.5 1.5 0 0 1 2.5 17V7c0-.827.673-1.5 1.5-1.5"
          opacity="0.5"
        />
        <path
          fill="currentColor"
          d="M8 11a2 2 0 1 1 4 0a2 2 0 0 1-4 0m8.2 5H7.8c-.696 0-1.135-.767-.773-1.356l2.4-3.934a.9.9 0 0 1 1.546 0l2.4 3.934c.362.59-.077 1.356-.773 1.356"
        />
      </svg>
    ),
  },
  {
    title: "نوشته‌های وبلاگ",
    href: "/admin/blog/posts",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          d="M20.849 8.713a3.932 3.932 0 0 0-5.562-5.561l-.887.887l.038.111a8.75 8.75 0 0 0 2.093 3.32a8.75 8.75 0 0 0 3.43 2.13z"
          opacity="0.5"
        />
        <path
          fill="currentColor"
          d="m14.439 4l-.039.038l.038.112a8.75 8.75 0 0 0 2.093 3.32a8.75 8.75 0 0 0 3.43 2.13l-8.56 8.56c-.578.577-.867.866-1.185 1.114a6.6 6.6 0 0 1-1.211.748c-.364.174-.751.303-1.526.561l-4.083 1.361a1.06 1.06 0 0 1-1.342-1.341l1.362-4.084c.258-.774.387-1.161.56-1.525q.309-.646.749-1.212c.248-.318.537-.606 1.114-1.183z"
        />
        <path
          fill="currentColor"
          d="M5.492 4.045L4.045 5.492C2.682 6.855 2 7.537 2 8.384s.682 1.53 2.045 2.893l1.558 1.558l.236-.236l6.996-6.996l-1.558-1.558C9.913 2.682 9.23 2 8.384 2s-1.529.682-2.892 2.045m12.904 7.119L11.4 18.16l-.236.236l1.56 1.559C14.086 21.318 14.767 22 15.615 22s1.529-.682 2.892-2.045l1.447-1.447C21.318 17.145 22 16.463 22 15.616c0-.848-.682-1.53-2.045-2.893z"
          opacity="0.5"
        />
        <path
          fill="currentColor"
          d="m20.109 12.877l-1.17 1.17A.75.75 0 0 0 20 15.106l1.15-1.15a28 28 0 0 0-1.041-1.08M9.766 2.613L8.439 3.939A.75.75 0 1 0 9.5 5l1.365-1.364a15 15 0 0 0-1.1-1.022"
        />
      </svg>
    ),
  },
  {
    title: "دسته‌های وبلاگ",
    href: "/admin/blog/categories",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          d="M16 22c-1.886 0-2.828 0-3.414-.586c-.503-.502-.574-1.267-.584-2.664L12 17.25V6.75l.002-1.5c.01-1.397.081-2.162.584-2.664C13.172 2 14.114 2 16 2h2c1.886 0 2.828 0 3.414.586S22 4.114 22 6v12c0 1.886 0 2.828-.586 3.414S19.886 22 18 22z"
          opacity="0.5"
        />
        <path
          fill="currentColor"
          d="M15 8.25h-3v1.5h3a.75.75 0 0 0 0-1.5m-1-3h-1.998L12 6.75h2a.75.75 0 0 0 0-1.5m0 6h-2v1.5h2a.75.75 0 0 0 0-1.5m1 3h-3v1.5h3a.75.75 0 0 0 0-1.5m-1 3h-2l.002 1.5H14a.75.75 0 0 0 0-1.5m-6-2.27V7a7.9 7.9 0 0 1-3 .59A7.9 7.9 0 0 1 2 7v7.98c0 .622 0 .934.038 1.24a5 5 0 0 0 .25 1.056c.102.29.241.569.52 1.126l1.468 2.937a.809.809 0 0 0 1.448 0l1.468-2.937c.279-.557.418-.835.52-1.126a5 5 0 0 0 .25-1.057C8 15.914 8 15.602 8 14.98"
        />
        <path
          fill="currentColor"
          d="M5 2a3 3 0 0 1 3 3v2a7.9 7.9 0 0 1-3 .589A7.9 7.9 0 0 1 2 7V5a3 3 0 0 1 3-3"
          opacity="0.5"
        />
      </svg>
    ),
  },
  {
    title: "مدیریت صفحات",
    href: "/admin/pages",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          d="m11.51 2.26l-.01 2.835c0 1.097 0 2.066.105 2.848c.114.847.375 1.694 1.067 2.385c.69.691 1.538.953 2.385 1.067c.781.105 1.751.105 2.848.105h4.052q.02.232.028.5H22c0-.268 0-.402-.01-.56a5.3 5.3 0 0 0-.958-2.641c-.094-.128-.158-.204-.285-.357C19.954 7.494 18.91 6.312 18 5.5c-.81-.724-1.921-1.515-2.89-2.161c-.832-.556-1.248-.834-1.819-1.04a6 6 0 0 0-.506-.154c-.384-.095-.758-.128-1.285-.14z"
        />
        <path
          fill="currentColor"
          d="M2 13.662V9.775C2 6.11 2 4.277 3.172 3.139C4.343 2 6.239 2 10.03 2c.591 0 1.068 0 1.47.015l.01.244l-.01 2.749v.18c0 1.059.003 1.995.105 2.755c.114.847.375 1.694 1.067 2.385c.69.691 1.538.953 2.385 1.067c.781.105 1.751.105 2.848.105h4.052q.02.232.028.5h.008c.007.357.007.765.007 1.238v1.106l-.012.006a5 5 0 0 0-.267.146a3.17 3.17 0 0 1-3.43 0a2.38 2.38 0 0 0-2.572 0a3.17 3.17 0 0 1-3.43 0a2.38 2.38 0 0 0-2.572 0a3.17 3.17 0 0 1-3.43 0a2.38 2.38 0 0 0-2.572 0c-.138.088-.206.133-.256.158c-.386.194-1.017.027-1.459-.29z"
          opacity="0.5"
        />
        <path
          fill="currentColor"
          d="M10 22h4c3.771 0 5.657 0 6.829-.933c1.096-.874 1.166-2.246 1.171-4.881l-.012.005a5 5 0 0 0-.267.12c-1.039.55-2.392.55-3.43 0a2.82 2.82 0 0 0-2.572 0c-1.039.55-2.392.55-3.43 0a2.82 2.82 0 0 0-2.573 0c-1.038.55-2.39.55-3.43 0a2.82 2.82 0 0 0-2.572 0a4 4 0 0 1-.255.129c-.386.159-1.017.022-1.459-.238c.005 2.625.077 3.993 1.171 4.865C4.343 22 6.23 22 10 22"
        />
      </svg>
    ),
  },
  {
    title: "تنظیمات سئو",
    href: "/admin/seo/meta-overrides",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <g
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.5"
        >
          <path
            d="m22 7l-7.38 7.335c-.997.991-1.496 1.487-2.115 1.487s-1.117-.496-2.115-1.488l-.24-.238c-.997-.992-1.497-1.489-2.116-1.489s-1.118.497-2.115 1.49L2 18"
            opacity="0.5"
          />
          <path d="M22 12.546V7h-5.582" />
        </g>
      </svg>
    ),
  },
  {
    title: "اطلاعات سایت",
    href: "/admin/settings/site-info",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M14.279 2.152C13.909 2 13.439 2 12.5 2s-1.408 0-1.779.152a2 2 0 0 0-1.09 1.083c-.094.223-.13.484-.145.863a1.62 1.62 0 0 1-.796 1.353a1.64 1.64 0 0 1-1.579.008c-.338-.178-.583-.276-.825-.308a2.03 2.03 0 0 0-1.49.396c-.318.242-.553.646-1.022 1.453c-.47.807-.704 1.21-.757 1.605c-.07.526.074 1.058.4 1.479c.148.192.357.353.68.555c.477.297.783.803.783 1.361s-.306 1.064-.782 1.36c-.324.203-.533.364-.682.556a2 2 0 0 0-.399 1.479c.053.394.287.798.757 1.605s.704 1.21 1.022 1.453c.424.323.96.465 1.49.396c.242-.032.487-.13.825-.308a1.64 1.64 0 0 1 1.58.008c.486.28.774.795.795 1.353c.015.38.051.64.145.863c.204.49.596.88 1.09 1.083c.37.152.84.152 1.779.152s1.409 0 1.779-.152a2 2 0 0 0 1.09-1.083c.094-.223.13-.483.145-.863c.02-.558.309-1.074.796-1.353a1.64 1.64 0 0 1 1.579-.008c.338.178.583.276.825.308c.53.07 1.066-.073 1.49-.396c.318-.242.553-.646 1.022-1.453c.47-.807.704-1.21.757-1.605a2 2 0 0 0-.4-1.479c-.148-.192-.357-.353-.68-.555c-.477-.297-.783-.803-.783-1.361s.306-1.064.782-1.36c.324-.203.533-.364.682-.556a2 2 0 0 0 .399-1.479c-.053-.394-.287-.798-.757-1.605s-.704-1.21-1.022-1.453a2.03 2.03 0 0 0-1.49-.396c-.242.032-.487.13-.825.308a1.64 1.64 0 0 1-1.58-.008a1.62 1.62 0 0 1-.795-1.353c-.015-.38-.051-.64-.145-.863a2 2 0 0 0-1.09-1.083"
          clipRule="evenodd"
          opacity="0.5"
        />
        <path
          fill="currentColor"
          d="M15.523 12c0 1.657-1.354 3-3.023 3s-3.023-1.343-3.023-3S10.83 9 12.5 9s3.023 1.343 3.023 3"
        />
      </svg>
    ),
  },
  {
    title: "پیکربندی سایت",
    href: "/admin/settings/site-config",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
      >
        <path
          fill="currentColor"
          d="M22 12c0 5.523-4.477 10-10 10S2 17.523 2 12S6.477 2 12 2s10 4.477 10 10"
          opacity="0.5"
        />
        <path
          fill="currentColor"
          d="M12 9a2 2 0 1 0 0-4a2 2 0 0 0 0 4m-5.707.31a.75.75 0 0 0-.586 1.38l.002.001l.002.001l.01.004l.032.014a15 15 0 0 0 .572.225c.38.145.914.338 1.527.53c.988.312 2.236.64 3.398.748v1.24c0 .43-.124.853-.357 1.216l-2.524 3.925a.75.75 0 0 0 1.262.812l2.37-3.686l2.368 3.686a.75.75 0 0 0 1.262-.812l-2.524-3.925a2.25 2.25 0 0 1-.357-1.217v-1.239c1.162-.108 2.41-.436 3.399-.748a28 28 0 0 0 2.098-.755l.033-.014l.01-.004l.002-.001a.75.75 0 0 0-.585-1.381l-.007.003l-.027.011l-.11.045q-.148.061-.42.164c-.36.137-.865.32-1.444.502c-1.178.37-2.588.715-3.699.715s-2.52-.345-3.698-.715a27 27 0 0 1-1.974-.711L6.3 9.313z"
        />
      </svg>
    ),
  },
];

export const menu = allMenu.filter(
  (item) =>
    !isDeveloperMenuHref(item.href) && (!item.feature || isAdminFeatureEnabled(item.feature)),
);

export default function AdminMenu() {
  const pathname = usePathname();
  const groups = [
    { title: "فروش", paths: ["/admin", "/admin/orders", "/admin/tracking", "/admin/offers", "/admin/campaigns", "/admin/assistant", "/admin/accounting", "/admin/zibal-refunds"] },
    { title: "کالا و موجودی", paths: ["/admin/catalog", "/admin/inventory-comparison", "/admin/media"] },
    { title: "ارسال و بازارها", paths: ["/admin/tapin", "/admin/transport", "/admin/digikala", "/admin/snapp", "/admin/basalaam", "/admin/holoo", "/admin/marketplace-health"] },
    { title: "محتوا", paths: ["/admin/blog", "/admin/pages", "/admin/slide", "/admin/seo", "/admin/reviews"] },
  ];
  const matches = (href: string, prefix: string) => href === prefix || (prefix !== "/admin" && href.startsWith(`${prefix}/`));
  const grouped = groups.map((group) => ({ ...group, items: menu.filter((item) => group.paths.some((path) => matches(item.href, path))) }));
  grouped.push({ title: "پشتیبانی و تنظیمات", paths: [], items: menu.filter((item) => !groups.some((group) => group.paths.some((path) => matches(item.href, path)))) });

  return (
    <Box
      component="nav"
      aria-label="بخش‌های مدیریت"
      sx={{
        display: "grid",
        gap: 0.5,
        "& .MuiListItemIcon-root": {
          minWidth: 36,
        },
      }}
    >
      {grouped.filter((group) => group.items.length > 0).map((group) => (
        <Box
          component="details"
          key={group.title}
          open={group.items.some((item) => pathname === item.href || (item.href !== "/admin" && pathname.startsWith(`${item.href}/`)))}
          sx={{
            overflow: "hidden",
            borderBottom: "1px solid",
            borderColor: "divider",
            pb: 0.75,
            "& summary": {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1,
              minHeight: 44,
              px: 1,
              borderRadius: 1.5,
              cursor: "pointer",
              color: "text.secondary",
              fontWeight: 700,
              fontSize: 13,
              listStyle: "none",
              userSelect: "none",
              "&::-webkit-details-marker": { display: "none" },
              "&:hover": { color: "primary.main", bgcolor: "action.hover" },
              "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
            },
            "&[open] .admin-menu-group-chevron": { transform: "rotate(180deg)" },
          }}
        >
          <Box component="summary">
            <Box component="span">{group.title}</Box>
            <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.75, color: "text.disabled" }}>
              <Box component="span" sx={{ fontSize: 11, fontWeight: 600 }}>{group.items.length}</Box>
              <ExpandMoreRoundedIcon className="admin-menu-group-chevron" sx={{ fontSize: 19, transition: "transform 160ms ease" }} />
            </Box>
          </Box>
          <List disablePadding>
          {group.items.map((item) => (
        <ListItem key={item.href} disablePadding>
          <ListItemButton
            LinkComponent={Link}
            href={item.href}
            aria-label={item.title}
            selected={pathname === item.href || (item.href !== "/admin" && pathname.startsWith(`${item.href}/`))}
            sx={{
              minHeight: 46,
              borderRadius: "12px",
              px: 1.5,
              "&.Mui-selected": {
                bgcolor: "rgba(42, 90, 68, .1)",
                color: "primary.main",
              },
            }}
          >
            {item.icon && (
              <ListItemIcon sx={{ color: "inherit" }}>{item.icon}</ListItemIcon>
            )}
            <ListItemText primary={item.title} primaryTypographyProps={{ fontSize: 13.5, fontWeight: 600 }} />
          </ListItemButton>
        </ListItem>
          ))}
          </List>
        </Box>
      ))}
      <List disablePadding><DeveloperMenu /></List>
    </Box>
  );
}
