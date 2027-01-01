import type { ChangeEvent } from 'react';
import { acceptAttribute, getTemplates, TranslatableString, useFileWidgetProps } from '@rjsf/utils';
import type {
  FileInfoType,
  FormContextType,
  Registry,
  RJSFSchema,
  StrictRJSFSchema,
  UiSchema,
  WidgetProps,
} from '@rjsf/utils';

import RichDescription from '../RichDescription.tsx';

function FileInfoPreview<
  T = unknown,
  S extends StrictRJSFSchema = RJSFSchema,
  F extends FormContextType = FormContextType,
>({ fileInfo, registry }: { fileInfo: FileInfoType; registry: Registry<T, S, F> }) {
  const { translateString } = registry;
  const { dataURL, type, name } = fileInfo;
  if (!dataURL) {
    return null;
  }
  const previewLabel = translateString(TranslatableString.PreviewLabel);

  // If type is JPEG or PNG then show image preview.
  // Originally, any type of image was supported, but this was changed into a whitelist
  // since SVGs and animated GIFs are also images, which are generally considered a security risk.
  if (['image/jpeg', 'image/png'].includes(type)) {
    return <img src={dataURL} alt={previewLabel} style={{ maxWidth: '100%' }} className='rjsf-file-preview' />;
  }

  // otherwise, let users download file

  return (
    <>
      {' '}
      <a download={`preview-${name}`} href={dataURL} className='rjsf-file-download'>
        {previewLabel}
      </a>
    </>
  );
}

function FilesInfo<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>({
  filesInfo,
  registry,
  preview,
  onRemove,
  uiSchema,
  disabled,
}: {
  filesInfo: FileInfoType[];
  registry: Registry<T, S, F>;
  preview?: boolean;
  onRemove: (index: number) => void;
  uiSchema?: UiSchema<T, S, F>;
  disabled?: boolean;
}) {
  if (filesInfo.length === 0) {
    return null;
  }
  const { translateString } = registry;

  const { RemoveButton } = registry.templates.ButtonTemplates;

  return (
    <ul className='rjsf-file-info'>
      {filesInfo.map((fileInfo, key) => {
        const { name, size, type } = fileInfo;
        const handleRemove = () => onRemove(key);
        return (
          // oxlint-disable-next-line react/no-array-index-key
          <li key={key}>
            <RichDescription
              description={translateString(TranslatableString.FilesInfo, [name, type, String(size)])}
              registry={registry}
              uiSchema={uiSchema}
            />
            {preview && <FileInfoPreview<T, S, F> fileInfo={fileInfo} registry={registry} />}
            <RemoveButton disabled={disabled} onClick={handleRemove} registry={registry} />
          </li>
        );
      })}
    </ul>
  );
}

/**
 *  The `FileWidget` is a widget for rendering file upload fields.
 *  It is typically used with a string property with data-url format.
 */
function FileWidget<T = unknown, S extends StrictRJSFSchema = RJSFSchema, F extends FormContextType = FormContextType>(
  props: WidgetProps<T, S, F>,
) {
  const { disabled, readonly, required, multiple, onChange, value, options, registry, uiSchema } = props;
  const { filesInfo, handleChange, handleRemove } = useFileWidgetProps(value, onChange, multiple);
  const { BaseInputTemplate } = getTemplates<T, S, F>(registry, options);

  const handleOnChangeEvent = (event: ChangeEvent<HTMLInputElement>) => {
    // Some pickers re-fire `change` with an empty FileList on cancel; an empty list would clear the value
    if (event.target.files?.length) {
      // handleChange is async; DOM event handlers are void-returning, so we intentionally don't await
      // oxlint-disable-next-line no-void
      void handleChange(event.target.files);
    }
  };

  return (
    <div>
      <BaseInputTemplate
        {...props}
        disabled={disabled || readonly}
        type='file'
        required={value ? false : required} // this turns off HTML required validation when a value exists
        onChangeOverride={handleOnChangeEvent}
        value=''
        accept={acceptAttribute(options.accept)}
      />
      <FilesInfo<T, S, F>
        filesInfo={filesInfo}
        onRemove={handleRemove}
        registry={registry}
        preview={options.filePreview}
        uiSchema={uiSchema}
        disabled={disabled || readonly}
      />
    </div>
  );
}

export default FileWidget;
