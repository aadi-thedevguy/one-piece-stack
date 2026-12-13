import { useTranslation } from "~/lib/i18n";

function Whythis() {
  const { t } = useTranslation("marketing");
  return <div>{t("marketing.whyThis.placeholder")}</div>;
}

export default Whythis;
