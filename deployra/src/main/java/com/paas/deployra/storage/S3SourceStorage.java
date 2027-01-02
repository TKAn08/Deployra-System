package com.paas.deployra.storage;

import com.paas.deployra.paas.SourceUpload;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3ClientBuilder;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Pattern;

/**
 * Lưu trữ file zip mã nguồn trên AWS S3 (dùng cho mô hình 2 EC2 để Management
 * Server và Deployment Server dùng chung kho lưu trữ).
 *
 * <p>
 * Xác thực qua {@link DefaultCredentialsProvider} (ưu tiên IAM Role / Instance
 * Profile của EC2), không lưu access key trong code hoặc database.
 */
@Component
@ConditionalOnProperty(name = "deployra.storage.type", havingValue = "s3")
public class S3SourceStorage implements SourceStorage {

    private static final Pattern KEY = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._/-]{0,299}");

    private final S3Client s3;
    private final String bucket;
    private final String prefix;

    @Autowired
    public S3SourceStorage(
            @Value("${deployra.storage.s3.bucket}") String bucket,
            @Value("${deployra.storage.s3.region:ap-southeast-1}") String region,
            @Value("${deployra.storage.s3.prefix:}") String prefix,
            @Value("${deployra.storage.s3.endpoint:}") String endpoint) {
        this(buildClient(region, endpoint), bucket, prefix);
    }

    S3SourceStorage(S3Client s3, String bucket, String prefix) {
        if (bucket == null || bucket.isBlank()) {
            throw new IllegalArgumentException("Thiếu cấu hình deployra.storage.s3.bucket");
        }
        this.s3 = s3;
        this.bucket = bucket.trim();
        this.prefix = normalizePrefix(prefix);
    }

    private static S3Client buildClient(String region, String endpoint) {
        S3ClientBuilder builder = S3Client.builder()
                .region(Region.of(region == null || region.isBlank() ? "ap-southeast-1" : region.trim()))
                .credentialsProvider(DefaultCredentialsProvider.builder().build());
        if (endpoint != null && !endpoint.isBlank()) {
            builder.endpointOverride(URI.create(endpoint.trim())).forcePathStyle(true);
        }
        return builder.build();
    }

    @Override
    public SourceUpload.StorageBackend backend() {
        return SourceUpload.StorageBackend.S3;
    }

    @Override
    public void put(String objectKey, InputStream data, long sizeBytes) {
        String s3Key = toS3Key(objectKey);
        Path temp = null;
        try {
            temp = Files.createTempFile("deployra-s3-upload-", ".tmp");
            long written;
            try (OutputStream out = Files.newOutputStream(temp)) {
                written = data.transferTo(out);
            }
            if (sizeBytes >= 0 && written != sizeBytes) {
                throw new StorageException("Dung lượng nhận được (" + written + " byte) không khớp với khai báo ("
                        + sizeBytes + " byte)");
            }
            PutObjectRequest request = PutObjectRequest.builder()
                    .bucket(bucket)
                    .key(s3Key)
                    .contentType("application/zip")
                    .contentLength(written)
                    .build();
            s3.putObject(request, RequestBody.fromFile(temp));
        } catch (IOException e) {
            throw new StorageException("Không đọc được dữ liệu upload để ghi lên S3", e);
        } catch (SdkException e) {
            throw new StorageException("Không ghi được file lên S3: " + e.getMessage(), e);
        } finally {
            if (temp != null) {
                try {
                    Files.deleteIfExists(temp);
                } catch (IOException ignored) {
                }
            }
        }
    }

    @Override
    public InputStream open(String objectKey) {
        String s3Key = toS3Key(objectKey);
        try {
            GetObjectRequest request = GetObjectRequest.builder()
                    .bucket(bucket)
                    .key(s3Key)
                    .build();
            return s3.getObject(request);
        } catch (NoSuchKeyException e) {
            throw new StorageException("Không tìm thấy file trên S3: " + objectKey, e);
        } catch (SdkException e) {
            throw new StorageException("Không đọc được file từ S3: " + e.getMessage(), e);
        }
    }

    @Override
    public void delete(String objectKey) {
        String s3Key = toS3Key(objectKey);
        try {
            DeleteObjectRequest request = DeleteObjectRequest.builder()
                    .bucket(bucket)
                    .key(s3Key)
                    .build();
            s3.deleteObject(request);
        } catch (SdkException e) {
            throw new StorageException("Không xoá được file trên S3: " + e.getMessage(), e);
        }
    }

    private String toS3Key(String objectKey) {
        validateKey(objectKey);
        return prefix.isEmpty() ? objectKey : prefix + "/" + objectKey;
    }

    private static void validateKey(String objectKey) {
        if (objectKey == null || !KEY.matcher(objectKey).matches()
                || objectKey.contains("..")
                || objectKey.contains("//")
                || objectKey.contains("/./")
                || objectKey.contains("/.")
                || objectKey.endsWith("/")) {
            throw new StorageException("Object key không hợp lệ");
        }
    }

    private static String normalizePrefix(String prefix) {
        if (prefix == null || prefix.isBlank()) {
            return "";
        }
        String trimmed = prefix.trim();
        while (trimmed.startsWith("/")) {
            trimmed = trimmed.substring(1);
        }
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        return trimmed;
    }
}
