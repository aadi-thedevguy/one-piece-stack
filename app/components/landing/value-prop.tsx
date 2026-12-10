import { useTranslation } from "~/lib/i18n";

function ValueProp() {
  const { t } = useTranslation("marketing");
  return <div>{t("marketing.valueProp.placeholder")}</div>;
}

export default ValueProp;
